import assert from "node:assert/strict";
import test from "node:test";
import { suggestMusicAsync } from "../../lib/music-search-worker";
import { includeMusicArrivals, musicSuggestionReader, projectMusic } from "../../lib/music-suggest";
import { findMusicArtist, musicForArtistIndex, searchMusic } from "../../lib/music";
import { groupArtistProfiles, groupMusicCatalog } from "../../lib/music-artist-groups";
import { gains, mixTracks } from "../../lib/music-automix";
import type { MusicArtist, MusicIndex, MusicTrack } from "../../lib/music-types";
import { hasPlayablePlaylistSource, loadMoodPlaylists, resolveMoodPlaylistTracks } from "../../lib/mood-playlists";

const singer: MusicArtist = {
  name: "محسن یگانه", slug: "mohsen-yeganeh", aliases: ["Mohsen Yeganeh"],
  sourceUrl: "", coverUrl: null, trackIds: ["song"], categories: [],
};
const song: MusicTrack = {
  id: "song", kind: "track", title: "Behet Ghol Midam", persianTitle: "بهت قول میدم",
  album: { id: "album/1", title: "Heart of Tehran", sourceUrl: "", coverUrl: null },
  artist: singer, artists: [singer], coverUrl: null, description: null, sourceUrl: "",
  publishedAt: null, category: "موسیقی ایرانی", sources: [],
  folder: { root: "Music", year: null, month: null, day: null },
};

test("the suggestion worker adds checked releases to an older snapshot exactly once", () => {
  const snapshot = projectMusic({ artists: [singer], tracks: [song] }, "before-release");
  const fresh = includeMusicArrivals(snapshot);
  assert.ok(fresh.tracks.length > 1);
  assert.equal(snapshot.tracks.length, 1);
  assert.equal(fresh.tracks.filter(track => track.id === song.id).length, 1);
  assert.equal(new Set(fresh.tracks.map(track => track.id)).size, fresh.tracks.length);
  const slugs = new Set(fresh.artists.map(artist => artist.slug));
  assert.ok(fresh.tracks.every(track => track.artistIds.every(slug => slugs.has(slug))));
  assert.equal(includeMusicArrivals(fresh), fresh);
});

test("music suggestions resolve Persian and English tracks, artist aliases and album links", () => {
  const find = musicSuggestionReader(projectMusic({ artists: [singer], tracks: [song] }, "test"));
  for (const q of ["بهت قول میدم", "Behet Ghol", "Mohsen Yeganeh", "محسن يگانه"]) {
    assert.equal(find(q, 10, true).items[0]?.imdbCode, song.id, q);
  }
  assert.equal(find("Mohsen Yeganeh", 10, true).artists[0]?.href, "/music/artists/mohsen-yeganeh");
  const album = find("heart of tehran", 10, true).items[0];
  assert.equal(album?.type, "Album");
  assert.equal(album && "href" in album ? album.href : null, "/music?album=album%2F1");
});

test('artist merges preserve old slugs, separate collaborators, and keep real songs ahead of unrelated albums',()=>{
  const first = {...singer,name:'حبیب',slug:'حبیب',aliases:[],trackIds:['one','both']};
  const second = {...first,slug:'habib',aliases:['حبیب','راغب'],trackIds:['two','both']};
  const other = {...first,name:'راغب',slug:'ragheb',aliases:['راغب','حبیب'],trackIds:['other','both']};
  const make=(id:string,artist:MusicArtist,plays:number):MusicTrack=>({...song,id,artist,artists:[artist],playCount:plays});
  const raw = {
    version:1 as const, source:'multi-source' as const, scope:'artist' as const,updatedAt:'',
    artists:[first,second,other],categories:[],scanned:{musicPages:0,videoPages:0,full:false},
    artistTrackIds:{حبیب:first.trackIds,habib:second.trackIds,ragheb:other.trackIds},
    tracks:[make('one',first,1),make('two',second,5),{...make('both',first,50),artists:[first,second,other]},
      {...make('other',other,99),album:{...song.album!,title:'Habibi Funk'}}],
  };
  const catalog=groupMusicCatalog(raw);
  assert.equal(catalog.artists.length,2);
  assert.equal(findMusicArtist(catalog,'habib'),findMusicArtist(catalog,'حبیب'));
  assert.equal(findMusicArtist(catalog,'راغب')?.slug,'ragheb');
  assert.deepEqual(musicForArtistIndex(catalog,'habib').map(t=>t.id),['two','one','both']);
  assert.deepEqual(catalog.tracks[2].artists.map(a=>a.slug),['حبیب','ragheb']);
  const find=musicSuggestionReader(projectMusic(raw,'pre-merge'));
  for(const name of ['habib','حبيب','حبیب محبیان']){
    assert.equal(find(name,5,true).artists[0].title,'حبیب');
    assert.notEqual(find(name,5,false).items[0].type,'Album');
    assert.equal(searchMusic(catalog,name)[0].id,'both');
  }
  assert.equal(find('راغب',5,true).artists[0].title,'راغب');
});

test('a shared display name without a matching canonical slug does not collapse distinct artist IDs',()=>{
  const a={...singer,name:'رضایا',slug:'rezaya',aliases:['رضایا']};
  assert.equal(groupArtistProfiles([a,{...a,slug:'another-rezaya'}]).profiles.length,2);
});

test('mix uses selection order and equal-power fades within volume limits',()=>{
  assert.deepEqual(mixTracks([song,{...song,id:'two'}],{ids:['two','missing','song','two'],seconds:6}).map(t=>t.id),['two','song']);
  for(const position of [-1,0,.2,.5,.9,1,2]){
    const [a,b]=gains(position,.65);
    assert.ok(Math.abs(Math.hypot(a,b)-.65)<1e-8);
    assert.ok(a>=0&&b>=0&&a<=.65&&b<=.65);
  }
});

test("the actual worker can search the packaged catalog", { timeout: 20_000 }, async () => {
  for (const q of ["ABBA", "محسن یگانه"]) {
    const result = await suggestMusicAsync(q, 8, true);
    assert.ok(result.items.length, q);
    assert.ok(result.artists.length, q);
    if (q === "ABBA") {
      assert.equal(result.artists[0].href, "/music/artists/abba");
      assert.ok(result.items.every(item => !/sabbath/i.test(item.title)));
    }
  }
  for (const q of ["habib", "حبیب"]) {
    const result = await suggestMusicAsync(q,8,true);
    assert.equal(result.artists[0].title,"حبیب");
    assert.equal(result.artists.filter(a=>a.title==="حبیب").length,1);
    assert.ok(result.items.every(t=>t.artists.includes('حبیب')));
  }
});

test("music search keeps name prefixes, rejects inside-word coincidences and ranks exact albums", () => {
  const abba: MusicArtist = { ...singer, name: "ABBA", slug: "abba", aliases: ["آبا"] };
  const sabbath: MusicArtist = { ...singer, name: "Black Sabbath", slug: "black-sabbath", aliases: [] };
  const make = (id: string, name: string, artist: MusicArtist, albumTitle: string, plays: number): MusicTrack => ({
    ...song, id, title: name, persianTitle: name, artist, artists: [artist], playCount: plays,
    album: { ...song.album!, id: "album:" + id, title: albumTitle },
  });
  const wrong = make("wrong", "Sabbath Bloody Sabbath", sabbath, "Black Sabbath, Vol. 4", 1000);
  const deluxe = make("deluxe", "Dancing Queen", abba, "Arrival Deluxe", 100);
  const original = make("original", "Knowing Me, Knowing You", abba, "Arrival", 0);
  const index: MusicIndex = {
    version: 1, source: "multi-source", updatedAt: "",
    scanned: { musicPages: 0, videoPages: 0, full: false },
    tracks: [wrong, deluxe, original], artists: [sabbath, abba], categories: [],
  };
  const find = musicSuggestionReader(projectMusic(index, "test"));
  for (const q of ["abba", "abb", "آبا"]) {
    assert.deepEqual(find(q, 12, true).artists.map(a => a.title), ["ABBA"]);
    assert.deepEqual(find(q, 12, true).items.map(item => item.imdbCode), [deluxe.id, original.id]);
    assert.deepEqual(searchMusic(index, q).map(track => track.id), [deluxe.id, original.id]);
  }
  assert.equal(find("arrival", 12, true).items[0]?.imdbCode, "album:album:original");
  assert.ok(find("sabb", 12, true).items.some(item => item.imdbCode === wrong.id));
});

test("the first two Rain playlist tracks keep their identity and an available stream", { timeout: 40_000 }, async () => {
  const playlist = (await loadMoodPlaylists()).playlists.find(item => item.id === "iranian-rain");
  assert.ok(playlist);
  const ids = ["roz-4857db8548bdd0", "meloobit-6ee5b90801bbab"];
  assert.deepEqual(playlist.trackIds.slice(0, 2), ids);
  const tracks = await resolveMoodPlaylistTracks(playlist, ids);
  assert.deepEqual(tracks.map(track => track.id), ids);
  assert.ok(tracks.every(hasPlayablePlaylistSource));
});

import assert from "node:assert/strict";
import test from "node:test";
import { suggestMusicAsync } from "../../lib/music-search-worker";
import { musicSuggestionReader, projectMusic } from "../../lib/music-suggest";
import { searchMusic } from "../../lib/music";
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

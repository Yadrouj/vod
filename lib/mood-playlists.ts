import path from "node:path";
import { readFileSnapshot, type FileSnapshot } from "./file-snapshot";
import type { MusicTrack } from "./music-types";
import { loadHostedMusic } from "./hosted-music";
import { sousanTracks, sousanCollection } from './sousan-collection';
import { susanRoshanTracks, susanRoshanCollections } from './susan-roshan-collection';
import iranianEditorial from './data/iranian-music-selections.json';
import {selectedPublisherTracks,publisherMusicCollections} from './musicdel-selections';
import { regionalMusic } from './regional-music-collections';
import { yaldaPlaylist, yaldaTracks } from './yalda-playlist';
import { findMusicTrack, loadMusicIndex, normalizeMusicTrack } from "./music";
import { winterTracks, winterCollections } from './winter-music';
import room from './data/listening-room.json';
import { readFile } from 'node:fs/promises';
import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';
export type MoodPlaylist = { id: string; title: string; scope: string; mood: string; description: string; trackIds: string[]; covers: string[]; artistCount: number; updatedAt: string; selection?: string; inspiration?: {name:string;url:string}; publisher?: { name: string; url: string }; publishers?: { name: string; url: string }[]; artistSlug?: string };
let roomTracks: Promise<Map<string,MusicTrack>> | undefined;
function roomSnapshot() {
  return roomTracks ??= readFile(path.join(process.cwd(),'lib/data/listening-room-tracks.json.gz'))
    .then(buf=>promisify(gunzip)(buf)).then(buf=>new Map((JSON.parse(buf.toString()) as MusicTrack[]).map(t=>[t.id,t])))
    .catch(err=>{roomTracks=undefined;throw err});
}
export type MoodPlaylistIndex = { version: number; updatedAt: string; uniqueTracks: number; playlists: MoodPlaylist[] };
const cache: FileSnapshot<MoodPlaylistIndex> = {};
const tracksCache: FileSnapshot<{ tracks: MusicTrack[] }> = {};
const hostedPlaylistsCache: FileSnapshot<MoodPlaylistIndex> = {};
async function hostedPlaylists(): Promise<MoodPlaylistIndex> {
  try { return await readFileSnapshot(path.join(process.cwd(), "public/data/hosted-music-playlists.json"), hostedPlaylistsCache); }
  catch { return { version: 1, updatedAt: "", uniqueTracks: 0, playlists: [] }; }
}
export async function loadMoodTracks() {
  const [base, hosted, collections] = await Promise.all([
    readFileSnapshot(path.join(process.cwd(), "public/data/music-mood-tracks.json"), tracksCache).catch(() => ({ tracks: [] as MusicTrack[] })), loadHostedMusic(), hostedPlaylists(),
  ]);
  const ids = new Set(collections.playlists.flatMap(p => p.trackIds));
  return [...new Map([...(iranianEditorial.tracks as MusicTrack[]), ...selectedPublisherTracks, ...base.tracks, ...(hosted?.tracks ?? []).filter(t => ids.has(t.id)), ...sousanTracks, ...susanRoshanTracks, ...regionalMusic.tracks, ...winterTracks].map(track => [track.id, track])).values()];
}

export function hasPlayablePlaylistSource(track?: MusicTrack | null) {
  // Some music publishers label their directly playable MP3s as downloads.
  // Respect an explicit playback denial, but don't reject by that label alone.
  return Boolean(track?.sources.some(source =>
    source.available !== false && source.playback !== false &&
    (source.kind === "stream" || /\.(?:mp3|m4a|aac|wav|ogg|opus|flac|mp4|webm)(?=$|[?#])/i.test(source.url))));
}

/** Prefer the current catalog only when the saved playlist copy cannot play. */
export async function resolveMoodPlaylistTracks(playlist: MoodPlaylist, ids: string[]) {
  if (playlist.selection === 'winter-2026') {
    const selected = new Set(playlist.trackIds);
    const byId = new Map(winterTracks.map(track => [track.id, track]));
    return ids.filter(id => selected.has(id)).map(id => byId.get(id))
      .filter((track): track is MusicTrack => hasPlayablePlaylistSource(track)).map(normalizeMusicTrack);
  }
  if (playlist.id === yaldaPlaylist.id) {
    const snapshot = new Map(yaldaTracks.map(track => [track.id, track]));
    return ids.map(id => snapshot.get(id)).filter((track): track is MusicTrack => hasPlayablePlaylistSource(track));
  }
  if (playlist.selection === 'listening-room') {
    const snapshot = await roomSnapshot().catch(()=>null);
    if (snapshot && ids.every(id=>snapshot.has(id) && !id.startsWith("melodify-"))) return ids.map(id=>normalizeMusicTrack(snapshot.get(id)!));
    const current = await loadMusicIndex();
    return ids.map(id=>findMusicTrack(current,id)).filter((t): t is MusicTrack=>!!t && hasPlayablePlaylistSource(t));
  }
  const useCatalog = playlist.selection === "library-tags";
  const moodTracks = useCatalog ? undefined : await loadMoodTracks();
  const wanted = new Set(ids);
  const byId = new Map(moodTracks?.filter(track => wanted.has(track.id)).map(track => [track.id, track]));
  const catalog = useCatalog || ids.some(id=>id.startsWith("melodify-")) ? await loadMusicIndex() : undefined;
  const tracks = ids.map(id => {
    const track = byId?.get(id);
    if (useCatalog || id.startsWith("melodify-")) return findMusicTrack(catalog!, id);
    return track ? normalizeMusicTrack(track) : null;
  });
  if (!useCatalog && tracks.some(track => !hasPlayablePlaylistSource(track))) {
    const current = catalog ?? await loadMusicIndex();
    ids.forEach((id, i) => {
      if (hasPlayablePlaylistSource(tracks[i])) return;
      const replacement = findMusicTrack(current, id);
      if (replacement && (!tracks[i] || hasPlayablePlaylistSource(replacement))) tracks[i] = replacement;
    });
  }
  const seen = new Set<string>();
  return tracks.filter((track): track is MusicTrack => !!track && hasPlayablePlaylistSource(track) && !seen.has(track.id) && !!seen.add(track.id));
}
export async function loadMoodPlaylists(): Promise<MoodPlaylistIndex> {
  const [base, hosted] = await Promise.all([
    readFileSnapshot(path.join(process.cwd(), "public/data/music-mood-playlists.json"), cache).catch(() => ({ version: 1, updatedAt: "", uniqueTracks: 0, playlists: [] } as MoodPlaylistIndex)), hostedPlaylists(),
  ]);
  const instagramTrack = sousanTracks.find(track => track.id === 'editorial-sousan-mikham-beram-az-in-diyar-remix');
  const editorial: MoodPlaylist[] = [...winterCollections, ...room.playlists, ...regionalMusic.playlists, ...iranianEditorial.playlists, ...publisherMusicCollections, sousanCollection, ...susanRoshanCollections, yaldaPlaylist];
  const editorialIds = new Set(editorial.map(playlist => playlist.id));
  const playlists = [...editorial, ...hosted.playlists.filter(playlist => !editorialIds.has(playlist.id)), ...base.playlists.filter(playlist => !editorialIds.has(playlist.id))].map(playlist => {
    if (playlist.id !== 'library-tag-instagram-trends' || !instagramTrack) return playlist;
    return { ...playlist, title: 'ترند اینستاگرام؛ منتخب‌ها', description: 'انتخاب تحریریه و کاربران؛ این مجموعه بیانگر رتبه‌بندی رسمی اینستاگرام نیست.',
      trackIds: [...new Set([instagramTrack.id, ...playlist.trackIds])], covers: [...new Set([instagramTrack.coverUrl, ...playlist.covers].filter((cover): cover is string => Boolean(cover)))].slice(0, 4), updatedAt: sousanCollection.updatedAt };
  });
  return { ...base, playlists, updatedAt: [base.updatedAt, hosted.updatedAt, ...editorial.map(playlist => playlist.updatedAt)].sort().at(-1) ?? '', uniqueTracks: new Set(playlists.flatMap(p => p.trackIds)).size };
}

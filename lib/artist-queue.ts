import { albumTracks } from "./album-library";
import type { MusicTrack } from "./music-types";
import { searchText } from "./typo-search";

export function artistLibrary(tracks: MusicTrack[]) {
  const valid = tracks.map(track => ({ ...track, sources: track.sources.filter(source => source.url?.trim()) }));
  const audio = albumTracks(valid, "audio");
  const video = albumTracks(valid, "video");
  const playable = new Set([...audio, ...video].map(track => track.id));
  return { audio, video, unavailable: tracks.filter(track => !playable.has(track.id)) };
}

export function artistTrackTitle(track: MusicTrack) {
  const title = (track.persianTitle || track.title).replace(/^دانلود\s+(?:آهنگ\s+)?(?:جدید\s+)?/, "").trim();
  const parts = title.split(/\s+[-–—]\s+/);
  if (parts.length > 1 && track.artists.some(artist => searchText(artist.name) === searchText(parts[0]))) {
    return parts.slice(1).join(" – ");
  }
  return title;
}

export function artistTrackMatches(tracks: MusicTrack[], query: string) {
  const needle = searchText(query);
  if (!needle) return tracks;
  return tracks.filter(track => searchText([
    track.persianTitle, track.title, track.album?.title,
    ...track.artists.flatMap(artist => [artist.name, artist.slug, ...(artist.aliases ?? [])]),
  ].filter(Boolean).join(" "), 1600).includes(needle));
}

/** Put the selected track first, retaining the remaining matches exactly once. */
export function artistQueue(matches: MusicTrack[], start?: MusicTrack, shuffle = false) {
  const index = start ? matches.findIndex(track => track.id === start.id) : 0;
  if (index < 0) return [];
  const queue = [...matches.slice(index), ...matches.slice(0, index)];
  if (shuffle) {
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
  }
  return queue;
}

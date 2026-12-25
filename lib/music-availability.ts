import type { MusicTrack } from "./music-types";

export function hasMusicPlayback(track: Pick<MusicTrack, "sources">) {
  return track.sources.some(source => source.url && source.available !== false && source.playback !== false);
}

/** A provider page is an alternative to missing media, never a playable URL. */
export function musicRecoveryLinks(track: MusicTrack) {
  const artist = track.artists.map(person => person.name).join(" · ") || track.artist.name;
  const title = track.persianTitle || track.title;
  const query = (title.includes(artist) ? title : artist + " " + title).trim();
  const exact = track.id === "melodify-2326" && track.title === "Sadegi Ebi";
  return {
    artist, title, exact,
    listen: exact ? "https://music.apple.com/us/song/1773270938" : "https://music.apple.com/us/search?term=" + encodeURIComponent(query),
    request: "/request?kind=music&q=" + encodeURIComponent(query),
  };
}

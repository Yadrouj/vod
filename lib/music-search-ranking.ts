import type { MusicArtist, MusicTrack } from "./music-types";
export const musicSearchTextKey = (value: string) => value.normalize("NFKD").toLocaleLowerCase().replace(/\p{M}/gu, "").replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[\u200c\s_-]+/g, " ").trim();
const artistNames = new WeakMap<MusicArtist,string[]>();
function normalizedNames(artist:MusicArtist) {
  let terms=artistNames.get(artist);
  if(!terms){terms=[artist.name,artist.slug,...artist.aliases??[]].map(musicSearchTextKey);artistNames.set(artist,terms);}
  return terms;
}
export function matchingMusicArtists(artists: MusicArtist[], query: string) {
  const key = musicSearchTextKey(query);
  if (!key) return [];
  return artists.filter(artist => normalizedNames(artist).some(value => value.includes(key)))
    .sort((a, b) => Number(normalizedNames(b)[0] === key) - Number(normalizedNames(a)[0] === key)
      || (b.trackCount ?? b.trackIds.length) - (a.trackCount ?? a.trackIds.length)
      || (b.playCount ?? 0) - (a.playCount ?? 0) || a.name.localeCompare(b.name, "fa"));
}
export function compareMusicPopularityYear(a: MusicTrack, b: MusicTrack) {
  return (b.playCount ?? 0) - (a.playCount ?? 0)
    || (Date.parse(b.publishedAt ?? "") || 0) - (Date.parse(a.publishedAt ?? "") || 0);
}

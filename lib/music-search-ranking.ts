import type { MusicArtist, MusicTrack } from "./music-types";
import { searchText } from "./typo-search";
import { resolveArtistIdentity } from './music-artist-identity';
export const musicSearchTextKey = (value: string) => searchText(value);

/** Normalized query may be a prefix of a word, but not a substring inside one. */
export function musicTextMatches(value: string, query: string) {
  return !!query && (value.startsWith(query) || value.includes(` ${query}`));
}

export function musicNameRank(value: string, query: string) {
  if (!musicTextMatches(value, query)) return 3;
  return value === query ? 0 : value.startsWith(query) ? 1 : 2;
}

const artistNames = new WeakMap<MusicArtist,string[]>();
function normalizedNames(artist:MusicArtist) {
  let terms=artistNames.get(artist);
  if(!terms){terms=[artist.name,artist.slug,...artist.aliases??[]].map(musicSearchTextKey);artistNames.set(artist,terms);}
  return terms;
}
export function exactMusicArtist(artists: MusicArtist[], query: string) {
  return resolveArtistIdentity(artists,query,musicSearchTextKey) ?? undefined;
}
export function matchingMusicArtists(artists: MusicArtist[], query: string) {
  const key = musicSearchTextKey(query);
  if (!key) return [];
  const matches: { artist: MusicArtist; rank: number }[] = [];
  for (const artist of artists) {
    let rank = 3;
    for (const name of normalizedNames(artist)) {
      rank = Math.min(rank, musicNameRank(name, key));
      if (rank === 0) break;
    }
    if (rank < 3) matches.push({ artist, rank });
  }
  return matches.sort(({ artist: a, rank: aRank }, { artist: b, rank: bRank }) => aRank - bRank
      || (b.trackCount ?? b.trackIds.length) - (a.trackCount ?? a.trackIds.length)
      || (b.playCount ?? 0) - (a.playCount ?? 0) || a.name.localeCompare(b.name, "fa"))
    .map(match => match.artist);
}
export function compareMusicPopularityYear(a: MusicTrack, b: MusicTrack) {
  return (b.playCount ?? 0) - (a.playCount ?? 0)
    || (Date.parse(b.publishedAt ?? "") || 0) - (Date.parse(a.publishedAt ?? "") || 0);
}

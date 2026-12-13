import { matchingArtistSlugs, identityKey, findRecordingMatch } from './creator-identities.mjs';
import { rankArtistTracks } from './music';
import type { CreatorProfiles, SingerProfile } from './creator-profile-types';
import type { MusicArtist, MusicArtistIndex, MusicTrack } from './music-types';

export { loadCreatorProfiles } from './creator-profile-store';

export function findSingerProfile(data: CreatorProfiles, slug: string) {
  const key = identityKey(slug);
  const direct=data.singers.find(profile=>identityKey(profile.slug)===key);
  if (direct) return direct;
  const names=data.singers.filter(profile=>[profile.name,profile.nameFa].some(name=>identityKey(name)===key));
  if (names.length===1) return names[0];
  const aliases=data.singers.filter(profile=>[...profile.artistSlugs,...profile.aliases].some(name=>identityKey(name)===key));
  return aliases.length===1 ? aliases[0] : null;
}

const trackMaps = new WeakMap<MusicArtistIndex, Map<string, MusicTrack>>();
export function tracksForSinger(index: MusicArtistIndex, profile: SingerProfile): MusicTrack[] {
  const slugs = matchingArtistSlugs(index.artists, profile);
  const ids = new Set<string>(slugs.flatMap((slug: string) => index.artistTrackIds?.[slug] || index.artists.find(artist => artist.slug === slug)?.trackIds || []));
  let map = trackMaps.get(index);
  if (!map) { map = new Map(index.tracks.map(track => [track.id, track])); trackMaps.set(index, map); }
  return rankArtistTracks([...ids].map(id => map!.get(id)).filter((track): track is MusicTrack => Boolean(track)));
}

export function singerAsArtist(profile: SingerProfile, tracks: MusicTrack[]): MusicArtist {
  return { slug: profile.slug, name: profile.nameFa, sourceUrl: profile.sources[0]?.url || profile.imageSourceUrl,
    aliases: [profile.name, profile.nameFa, ...profile.artistSlugs, ...profile.aliases], coverUrl: profile.imageUrl, profileImageUrl: profile.imageUrl,
    bio: profile.focusFa, profileSourceUrl: profile.imageSourceUrl, trackIds: tracks.map(track => track.id),
    categories: [...new Set(tracks.flatMap(track => [track.category, ...(track.moods || [])]).filter(Boolean))] };
}

/** Availability follows the current archive, not the last metadata import. */
export function singerRecordings(profile: SingerProfile, tracks: MusicTrack[]) {
  return profile.recordings.map(recording => ({ ...recording,
    archiveTrackId: findRecordingMatch(recording, tracks, [profile.name, profile.nameFa, ...profile.aliases])?.id || null }));
}

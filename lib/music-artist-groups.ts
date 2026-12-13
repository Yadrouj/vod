import { identityKey } from './creator-identities.mjs';
import type { MusicArtist, MusicArtistIndex, MusicIndex } from './music-types';

const habib = new Set(['habib', 'حبیب', 'habib mohebian', 'habib mohebbian', 'حبیب محبیان']);
const count = (a: MusicArtist) => a.trackCount ?? a.trackIds.length;

/** Match complete credits, never prefixes (Habib Koite) or shared first names.
 * A matching name alone is not evidence that two distinct artist IDs are one. */
export function groupArtistProfiles(artists: MusicArtist[]) {
  const groups = new Map<string, MusicArtist[]>();
  const owners = new Map<string,string>();
  const selfNamed = (a:MusicArtist) => Number(identityKey(a.slug) === identityKey(a.name));
  const canonical = new Set(artists.filter(selfNamed).map(a=>identityKey(a.slug)));
  for (const artist of artists) {
    const name = identityKey(artist.name);
    const slug = identityKey(artist.slug);
    const known = habib.has(name) && habib.has(slug);
    const key = known ? 'artist:habib' : name && canonical.has(name) && (name === slug || artist.aliases?.some(a => identityKey(a) === name))
      ? 'name:' + name : 'slug:' + artist.slug;
    if (name) owners.set(name,key);
    if (slug) owners.set(slug,key);
    const group = groups.get(key);
    if (group) group.push(artist);
    else groups.set(key, [artist]);
  }
  const bySlug = new Map<string, MusicArtist>();
  const profiles = Array.from(groups, ([key, group]) => {
    // Imported duet credits sometimes list the other singer as an alias.
    // Never let such an alias take over a different artist's profile.
    const ownAlias = (alias:string) => {
      const owner = owners.get(identityKey(alias));
      return !owner || owner === key;
    };
    if (group.length === 1 && key !== 'artist:habib') {
      const artist = group[0];
      if (!artist.aliases?.some(alias=>!ownAlias(alias))) return artist;
      const corrected = {...artist,aliases:artist.aliases.filter(ownAlias)};
      bySlug.set(artist.slug,corrected);
      return corrected;
    }
    group.sort((a,b) => count(b) - count(a) || selfNamed(b) - selfNamed(a) || a.slug.localeCompare(b.slug,'en'));
    const primary = group[0];
    const ids = [...new Set(group.flatMap(a => a.trackIds))];
    const aliases = new Set(group.flatMap(a => [a.slug, a.name, ...(a.aliases ?? []).filter(ownAlias)]));
    if (key === 'artist:habib') for (const alias of habib) aliases.add(alias);
    aliases.delete(primary.slug);
    const merged = {
      ...primary, aliases: [...aliases], trackIds: ids,
      trackCount: ids.length || group.reduce((n,a) => n + count(a), 0),
      profileImageUrl: group.find(a => a.profileImageUrl)?.profileImageUrl,
      coverUrl: group.find(a => a.coverUrl)?.coverUrl ?? null,
      bio: group.find(a => a.bio)?.bio,
      categories: [...new Set(group.flatMap(a => a.categories))],
    };
    for (const a of group) bySlug.set(a.slug, merged);
    return merged;
  });
  return { profiles, bySlug };
}

/** One pass per catalog revision; keep old URLs and track IDs addressable. */
export function groupMusicCatalog<T extends MusicIndex>(index: T): T {
  const {profiles, bySlug} = groupArtistProfiles(index.artists);
  if (!bySlug.size) return index;
  const artistTrackIds = (index as MusicIndex & Partial<MusicArtistIndex>).artistTrackIds;
  const idsByProfile = new Map<MusicArtist, Set<string>>();
  for (const [slug, profile] of bySlug) {
    const ids = idsByProfile.get(profile) ?? new Set(profile.trackIds);
    for (const id of artistTrackIds?.[slug] ?? []) ids.add(id);
    idsByProfile.set(profile, ids);
  }
  const tracks = index.tracks.map(track => {
    if (!track.artists.some(a => bySlug.has(a.slug))) return track;
    const refs = track.artists.map(credit => {
      const profile = bySlug.get(credit.slug);
      if (!profile) return credit;
      idsByProfile.get(profile)!.add(track.id);
      return { ...credit, name: profile.name, slug: profile.slug, aliases: profile.aliases };
    });
    const artists = [...new Map(refs.map(ref => [ref.slug,ref])).values()];
    return { ...track, artist: artists[0], artists };
  });
  const updatedIds = artistTrackIds && { ...artistTrackIds };
  for (const [profile, ids] of idsByProfile) {
    profile.trackIds = [...ids];
    if (updatedIds) updatedIds[profile.slug] = profile.trackIds;
    if (updatedIds || !('scope' in index)) profile.trackCount = ids.size;
  }
  return { ...index, artists: profiles, tracks, ...(updatedIds && {artistTrackIds:updatedIds}) };
}

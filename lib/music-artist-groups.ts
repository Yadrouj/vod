import { identityKey } from './creator-identities.mjs';
import { corroboratesBilingualName, singerIdentityTerms, type SingerIdentity } from './music-artist-identity';
import { normalizeMusicCredits } from './music-track-artists';
import { inheritAppliedMusicReleases } from './bundled-music-release';
import type { MusicArtist, MusicArtistIndex, MusicIndex } from './music-types';

const habib:SingerIdentity = {slug:'حبیب',name:'Habib',nameFa:'حبیب',
  aliases:['Habib Mohebian','Habib Mohebbian','حبیب محبیان'],artistSlugs:['habib','حبیب']};
const count = (a:MusicArtist) => a.trackCount ?? a.trackIds.length;
const addOwner = (map:Map<string,Set<string>>,term:string,owner:string) => {
  const key=identityKey(term);
  if (key) map.set(key,(map.get(key)??new Set()).add(owner));
};

/** A deterministic, provenance-backed identity map. A duet tag or a shared
 * display name is not permission to merge two people. */
export function groupArtistProfiles(artists:MusicArtist[],verified:SingerIdentity[]=[]) {
  const identities=[...verified];
  if (!identities.some(a=>singerIdentityTerms(a).some(n=>identityKey(n)==='habib'))) identities.push(habib);
  const known=new Map<string,Set<string>>();
  const identityById=new Map(identities.map(a=>[a.slug,a]));
  for (const a of identities) for (const term of singerIdentityTerms(a)) addOwner(known,term,a.slug);
  const uniqueKnown=(term:string) => {
    const ids=known.get(identityKey(term));
    return ids?.size===1 ? [...ids][0] : undefined;
  };
  const selfNamed = new Set(artists.filter(a=>identityKey(a.slug)===identityKey(a.name)).map(a=>identityKey(a.name)));
  const groups=new Map<string,MusicArtist[]>(),verifiedGroups=new Map<string,SingerIdentity>();
  const names=new Map<string,string>();
  for (const artist of artists) {
    const name=identityKey(artist.name),slug=identityKey(artist.slug);
    const knownId=uniqueKnown(artist.slug) ??
      (name===slug || corroboratesBilingualName(artist.name,artist.slug) ? uniqueKnown(artist.name) : undefined);
    const key=knownId ? 'verified:'+knownId :
      selfNamed.has(name) && (name===slug || corroboratesBilingualName(artist.name,artist.slug))
        ? 'name:'+name : 'slug:'+artist.slug;
    if (knownId) verifiedGroups.set(key,identityById.get(knownId)!);
    const label=!knownId && selfNamed.has(name) && name!==slug &&
      !corroboratesBilingualName(artist.name,artist.slug) && /^[a-z]+(?:-[a-z]+)*$/i.test(artist.slug)
      ? artist.slug.split('-').map(s=>s==='dj'?'DJ':s[0].toUpperCase()+s.slice(1)).join(' ') : artist.name;
    names.set(artist.slug,label);
    const group=groups.get(key);
    if (group) group.push(artist); else groups.set(key,[artist]);
  }
  // Multi-valued ownership makes the result independent of input order.
  const owners=new Map<string,Set<string>>();
  for (const [key,group] of groups) {
    for (const artist of group) {
      addOwner(owners,artist.slug,key);
      addOwner(owners,names.get(artist.slug)!,key);
    }
    const identity=verifiedGroups.get(key);
    if (identity) for (const term of singerIdentityTerms(identity)) addOwner(owners,term,key);
  }
  const bySlug=new Map<string,MusicArtist>();
  const profiles=[...groups].map(([key,group])=>{
    group.sort((a,b)=>count(b)-count(a) || a.slug.localeCompare(b.slug,'en'));
    const primary=group[0],identity=verifiedGroups.get(key);
    const canonicalSlug=identity?.slug ?? primary.slug;
    const aliases=[...new Set([
      ...group.flatMap(a=>[a.slug,names.get(a.slug)!,...a.aliases??[]]),
      ...(identity ? singerIdentityTerms(identity) : []),
    ])].filter(term=>{
      const assigned=owners.get(identityKey(term));
      return term!==canonicalSlug && (!assigned || assigned.size===1 && assigned.has(key));
    }).sort((a,b)=>a.localeCompare(b,'en'));
    const ids=[...new Set(group.flatMap(a=>a.trackIds))];
    const profile:MusicArtist={...primary,slug:canonicalSlug,name:identity?.nameFa || names.get(primary.slug)!,
      aliases,trackIds:ids,trackCount:ids.length || group.reduce((n,a)=>n+count(a),0),
      profileImageUrl:group.find(a=>a.profileImageUrl)?.profileImageUrl,
      coverUrl:group.find(a=>a.coverUrl)?.coverUrl??null,bio:group.find(a=>a.bio)?.bio,
      categories:[...new Set(group.flatMap(a=>a.categories))].sort()};
    for (const a of group) bySlug.set(a.slug,profile);
    bySlug.set(canonicalSlug,profile);
    return profile;
  });
  return {profiles,bySlug};
}

/** Rebuild memberships from actual credits, not old alias-expanded indexes.
 * Compact home rails retain their declared whole-archive counts. */
export function groupMusicCatalog<T extends MusicIndex>(index:T,verified:SingerIdentity[]=[]):T {
  const normalized=index.tracks.map(normalizeMusicCredits);
  const raw=new Map(index.artists.map(a=>[a.slug,a]));
  for (const track of normalized) for (const credit of track.artists) {
    if (!raw.has(credit.slug)) raw.set(credit.slug,{...credit,trackIds:[],coverUrl:track.coverUrl,
      categories:[track.category,...track.moods??[]].filter(Boolean)});
  }
  const {profiles,bySlug}=groupArtistProfiles([...raw.values()],verified);
  const membership=new Map<string,Set<string>>();
  const tracks=normalized.map(track=>{
    const refs=track.artists.map(credit=>{
      const profile=bySlug.get(credit.slug)!;
      const ids=membership.get(profile.slug)??new Set();
      ids.add(track.id);membership.set(profile.slug,ids);
      return {...credit,slug:profile.slug,name:profile.name,aliases:profile.aliases};
    });
    const artists=[...new Map(refs.map(a=>[a.slug,a])).values()];
    return {...track,artist:artists[0],artists};
  });
  const complete=!('scope' in index) || (index as Partial<MusicArtistIndex>).scope==='artist';
  for (const profile of profiles) {
    profile.trackIds=[...membership.get(profile.slug)??[]];
    if (complete) profile.trackCount=profile.trackIds.length;
  }
  const artistTrackIds=(index as Partial<MusicArtistIndex>).artistTrackIds;
  return inheritAppliedMusicReleases(index,{...index,artists:profiles,tracks,...(artistTrackIds ? {
    artistTrackIds:Object.fromEntries(profiles.map(a=>[a.slug,a.trackIds])),
  } : {})});
}

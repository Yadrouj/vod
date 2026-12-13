import { identityKey } from './creator-identities.mjs';
import type { MusicArtistRef } from './music-types';
import type { SingerProfile } from './creator-profile-types';

export type SingerIdentity = Pick<SingerProfile,'slug'|'name'|'nameFa'|'aliases'|'artistSlugs'>;
export function singerIdentityTerms(profile:SingerIdentity) {
  return [...new Set([profile.slug,profile.name,profile.nameFa,...profile.artistSlugs,...profile.aliases].filter(Boolean))];
}

/** Corroboration of an EXISTING bilingual display-name/slug pair, not fuzzy
 * matching between people. This must never be used to guess an identity. */
export function corroboratesBilingualName(name:string,slug:string) {
  if (!/[\u0600-\u06ff]/u.test(name) || !/^[a-z]+(?:[- ]+[a-z]+)*$/i.test(slug)) return false;
  const latin = slug.normalize('NFKD').toLowerCase().replace(/q/g,'gh').replace(/w/g,'v').replace(/[aeiouy\W_]/g,'');
  const map:Record<string,string>={ب:'b',پ:'p',ت:'t',ث:'s',ج:'j',چ:'ch',ح:'h',خ:'kh',د:'d',ذ:'z',ر:'r',ز:'z',ژ:'zh',س:'s',ش:'sh',ص:'s',ض:'z',ط:'t',ظ:'z',غ:'gh',ف:'f',ق:'gh',ک:'k',گ:'g',ل:'l',م:'m',ن:'n',ه:'h',و:'v'};
  const letters=identityKey(name).replace(/ /g,'');
  const withV=Array.from(letters,char=>map[char]??'').join('');
  return latin.length>=2 && (latin===withV || latin===withV.replace(/v/g,''));
}

type IdentityLookup = {raw:Map<string,MusicArtistRef>;slugs:Map<string,MusicArtistRef|null>;
  names:Map<string,MusicArtistRef|null>;aliases:Map<string,MusicArtistRef|null>};
const lookups=new WeakMap<MusicArtistRef[],Map<(value:string)=>string,IdentityLookup>>();
function addUnique(map:Map<string,MusicArtistRef|null>,key:string,artist:MusicArtistRef) {
  if (key) map.set(key,map.has(key) && map.get(key)!==artist ? null : artist);
}

/** Identity lookup must not let a secondary alias override another singer's
 * actual name/slug. An ambiguous secondary alias is not a redirect target. */
export function resolveArtistIdentity<T extends MusicArtistRef>(artists:T[],query:string,normalize:(value:string)=>string=identityKey):T|null {
  const key=normalize(query);
  if (!key) return null;
  let variants=lookups.get(artists);
  if (!variants) {variants=new Map();lookups.set(artists,variants);}
  let index=variants.get(normalize);
  if (!index) {
    index={raw:new Map(),slugs:new Map(),names:new Map(),aliases:new Map()};
    for (const artist of artists) {
      index.raw.set(artist.slug,artist);
      addUnique(index.slugs,normalize(artist.slug),artist);
      addUnique(index.names,normalize(artist.name),artist);
      for (const alias of artist.aliases??[]) addUnique(index.aliases,normalize(alias),artist);
    }
    variants.set(normalize,index);
  }
  if (index.raw.has(query)) return index.raw.get(query) as T;
  for (const bucket of [index.slugs,index.names,index.aliases]) {
    if (bucket.has(key)) return bucket.get(key) as T|null;
  }
  return null;
}

import { readFile, open, stat } from "node:fs/promises";
import {createHash} from "node:crypto";
import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import path from "node:path";
import { searchText, TypoSearchIndex } from "./typo-search";
import { TtlLruCache } from "./runtime-cache";
import { compareMusicPopularityYear, exactMusicArtist, matchingMusicArtists, musicNameRank, musicTextMatches } from "./music-search-ranking";
import type { MusicArtist, MusicIndex, MusicTrack } from "./music-types";
import { applyCurrentMusicReleases, currentMusicReleaseStamp } from './current-music-release';
import { groupArtistProfiles } from './music-artist-groups';
import { loadCreatorProfiles } from './creator-profile-store';
import type { SingerIdentity } from './music-artist-identity';
import { indianCatalog } from './indian-catalog';

const unzip=promisify(gunzip);
export const suggestFile=path.resolve("public/data/music-suggest-v2.json.gz");
export const bundledSuggestFile=path.resolve("lib/data/music-suggest-v2.json.gz");
export async function musicSourceStamp() {
  const parts=await Promise.all(["music-artists","hosted-music","melodify-library","creator-profiles"].map(async name=>{
    const f=await open(path.resolve("public/data",name+".json"),"r").catch(()=>null);
    if(!f)return "-";
    try{const block=Buffer.alloc(4096),{size,mtimeMs}=await f.stat();const {bytesRead}=await f.read(block,0,block.length,0);
      return size+":"+mtimeMs+":"+createHash("sha256").update(block.subarray(0,bytesRead)).digest("hex").slice(0,16);
    }finally{await f.close();}
  }));return [...parts, currentMusicReleaseStamp].join("|");
}
export function projectMusic(index:Pick<MusicIndex,"tracks"|"artists">, stamp:string, normalize:(t:MusicTrack)=>MusicTrack=t=>t) {
  const tracks=index.tracks.map(normalize).sort((a,b)=>compareMusicPopularityYear(a,b)||Number(!!b.coverUrl)-Number(!!a.coverUrl)||a.title.localeCompare(b.title)).map(t=>{
    const artists=t.artists.map(a=>a.name);
    const names=[...new Set([t.title,t.persianTitle,t.album?.title,...t.artists.flatMap(a=>[a.name,a.slug,...a.aliases??[]])].filter((name):name is string=>Boolean(name)))];
    const title=searchText(t.title), localized=searchText(t.persianTitle||t.title), artist=searchText(t.artists.map(a=>a.name).join(' '));
    return {id:t.id,name:t.persianTitle||t.title,artists,artistIds:t.artists.map(a=>a.slug),title,localized,artist,
      otherText:searchText([t.category,...t.moods??[],...t.searchAliases??[]].join(' '),1600),
      text:searchText([...names,t.category,...t.moods??[],...t.searchAliases??[]].join(" "),1600),
      ...(t.album?.id && t.album.title ? {album:[t.album.id,t.album.title,t.album.coverUrl] as const} : {}),
      video:t.kind==="video",cover:t.coverUrl,date:t.publishedAt,updated:t.detailCheckedAt??t.publishedAt,folderDate:[t.folder.year,t.folder.month,t.folder.day].filter(Boolean).join("-")};
  });
  const artists=index.artists.map(a=>({slug:a.slug,name:a.name,aliases:a.aliases,coverUrl:a.profileImageUrl||a.coverUrl,trackCount:a.trackCount??a.trackIds.length,playCount:a.playCount,trackIds:[],sourceUrl:"",categories:[]} satisfies MusicArtist));
  return {version:3,stamp,tracks,artists};
}
type Snapshot=ReturnType<typeof projectMusic>;

/** A deployed release can arrive before the next nightly suggestion build.
 * Add only missing IDs to the compact snapshot without reading music-index.json
 * or copying stream sources into the search worker. */
export function includeMusicArrivals(data: Snapshot): Snapshot {
  if (data.stamp?.endsWith(currentMusicReleaseStamp)) return data;
  const additions = applyCurrentMusicReleases<MusicIndex>({
    version: 1, source: 'multi-source', updatedAt: '', scanned: { musicPages: 0, videoPages: 0, full: false },
    tracks: [], artists: [], categories: [],
  });
  const known = new Set(data.tracks.map(track => track.id));
  const tracks = additions.tracks.filter(track => !known.has(track.id) && !track.idAliases?.some(id => known.has(id)));
  if (!tracks.length) return data;
  const counts = new Map<string, number>();
  for (const track of tracks) for (const artist of track.artists) {
    counts.set(artist.slug, (counts.get(artist.slug) ?? 0) + 1);
  }
  const artists = data.artists.map(artist => {
    const added = counts.get(artist.slug);
    if (!added) return artist;
    counts.delete(artist.slug);
    return { ...artist, trackCount: artist.trackCount + added };
  });
  const fresh = projectMusic({
    tracks,
    artists: additions.artists.filter(artist => counts.has(artist.slug)),
  }, data.stamp);
  return { ...data, artists: [...artists, ...fresh.artists], tracks: [...fresh.tracks, ...data.tracks] };
}

// The nightly compressed index may precede the Indian catalogue. Project
// the small metadata bundle directly, without opening the full music archive.
export function includeIndianSuggestions(data: Snapshot): Snapshot {
  const known = new Set(data.tracks.map(track => track.id));
  const tracks = indianCatalog.tracks.filter(track => !known.has(track.id));
  if (!tracks.length) return data;
  const counts = new Map<string, number>();
  for (const track of tracks) for (const artist of track.artists) {
    counts.set(artist.slug, (counts.get(artist.slug) ?? 0) + 1);
  }
  const artists = data.artists.map(artist => {
    const added = counts.get(artist.slug);
    if (!added) return artist;
    counts.delete(artist.slug);
    return { ...artist, trackCount: artist.trackCount + added };
  });
  const fresh = projectMusic({
    tracks, artists: indianCatalog.artists.filter(artist => counts.has(artist.slug)),
  }, data.stamp);
  return { ...data, tracks: [...fresh.tracks, ...data.tracks], artists: [...artists, ...fresh.artists] };
}

export function musicSuggestionReader(data:Snapshot,verified:SingerIdentity[]=[]) {
  // Snapshots may predate a profile merge. Expand only exact artist credits,
  // not whole song titles containing an artist's name.
  const {profiles, bySlug} = groupArtistProfiles(data.artists,verified);
  const tracks = data.tracks.map(t => {
    const credits=[...new Map(t.artistIds.map(id=>bySlug.get(id)).filter((a):a is MusicArtist=>!!a).map(a=>[a.slug,a])).values()];
    return {...t,artists:credits.map(a=>a.name),artistIds:credits.map(a=>a.slug),
      artist:searchText(credits.map(a=>a.name).join(' ')),
      text:searchText([t.title,t.localized,t.album?.[1],t.otherText,...credits.flatMap(a=>[a.name,a.slug,...a.aliases??[]])].join(' '),1600)};
  });
  const byArtist=new Map<string,typeof tracks>();
  for (const track of tracks) for (const id of track.artistIds) {
    const songs=byArtist.get(id);
    if (songs) songs.push(track); else byArtist.set(id,[track]);
  }
  let fuzzy:TypoSearchIndex<Snapshot["tracks"][number]>|undefined;
  function find(query:string,limit:number,includeArtists:boolean) {
    const key=searchText(query);
    let mode:"exact"|"none"|"similar"="exact",matchedQuery=key,corrections:string[]=[];
    const primary=exactMusicArtist(profiles,query);
    let hits=primary ? byArtist.get(primary.slug)??[] : key?tracks.filter(t=>musicTextMatches(t.text,key)):[];
    let artists=primary ? [primary] : matchingMusicArtists(profiles,key);
    if(!hits.length && !artists.length && key.length>=3){
      // Keep spelling correction bounded. Exact matching still covers the whole archive.
      fuzzy??=new TypoSearchIndex(tracks.slice(0,8000).map(t=>({item:t,text:t.text,names:[t.title,t.localized,t.artist,t.album?.[1]||'']})),musicTextMatches);
      const result=fuzzy.search(query); hits=result.items; mode=result.mode; matchedQuery=result.matchedQuery; corrections=result.corrections;
      artists=matchingMusicArtists(profiles,matchedQuery);
    } else if(!hits.length && !artists.length) mode="none";
    const needle=searchText(matchedQuery), buckets:typeof hits[]=[[],[],[],[],[]];
    const exact = exactMusicArtist(artists,needle);
    const exactName = exact && searchText(exact.name);
    if (exact) { hits=hits.filter(t=>t.artistIds.includes(exact.slug)); artists=[exact]; }
    const albums:Array<Map<string,Snapshot['tracks'][number]>>=[new Map(),new Map(),new Map()];
    for(const t of hits){const b=exactName && t.artists.some(a => searchText(a)===exactName)?0:t.title===needle||t.localized===needle?1:t.title.startsWith(needle)||t.localized.startsWith(needle)?2:t.artist.startsWith(needle)?3:4;if(buckets[b].length<limit)buckets[b].push(t);
      if(t.album && (!exactName || b === 0)){
        const rank=musicNameRank(searchText(t.album[1]),needle);
        const bucket=albums[rank];
        if(bucket && bucket.size<4 && !bucket.has(t.album[0]))bucket.set(t.album[0],t);
      }
    }
    const now=Date.now();
    return {corrections,matchedQuery,mode,artists:artists.slice(0,includeArtists ? 4 : 0).map(a=>({imdbCode:"artist:"+a.slug,title:a.name,href:"/music/artists/"+encodeURIComponent(a.slug),type:"artist",exactMatch:a.slug===exact?.slug,year:null,posterUrl:a.coverUrl,imdbRating:null,trackCount:a.trackCount})),
      items:[...albums.flatMap(bucket=>[...bucket.values()]).slice(0,4).map(t=>({imdbCode:'album:'+t.album![0],title:t.album![1],href:'/music?album='+encodeURIComponent(t.album![0]),year:null,type:'Album',posterUrl:t.album![2],imdbRating:null,artists:t.artists})),
        ...buckets.flat().slice(0,limit).map(t=>{const age=now-Date.parse(t.date||t.folderDate);return {imdbCode:t.id,title:t.name,year:Number(t.date?.match(/\b(19|20)\d{2}\b/)?.[0])||null,type:t.video?"Music video":"Track",posterUrl:t.cover,imdbRating:null,artists:t.artists,updatedAt:t.updated,isFresh:age>=0&&age<=7*86400000};})].slice(0,limit)};
  }
  const cache=new TtlLruCache<string,ReturnType<typeof find>>(500,60000);
  return (q:string,n:number,a:boolean)=>{const k=JSON.stringify([q,n,a]);return cache.get(k)??cache.set(k,find(q,n,a));};
}
let reader:ReturnType<typeof musicSuggestionReader>|undefined, revision="",checkAt=0,pending:Promise<NonNullable<typeof reader>>|undefined;
export async function loadMusicSuggestions(){
  if(reader && Date.now()<checkAt)return reader;
  if(pending)return pending;
  pending=(async()=>{
    const [stamp,info]=await Promise.all([musicSourceStamp(),stat(suggestFile).catch(()=>null)]);
    const rev=stamp+":"+info?.mtimeMs;
    if(!reader || rev!==revision){
      let data:Snapshot|undefined;
      // An outdated index can still answer queries. Never rebuild a hundreds-of-MB
      // catalog inside a live search worker while the application shares its RAM limit.
      for(const file of [suggestFile,bundledSuggestFile]){
        try{const snapshot=JSON.parse((await unzip(await readFile(file))).toString()) as Snapshot;
          if(snapshot.version===3&&snapshot.tracks?.length&&Array.isArray(snapshot.artists)){data=snapshot;break;}}
        catch{/* Try the packaged snapshot. */}
      }
      if(!data)throw Error('Music suggestion snapshot missing');
      reader=musicSuggestionReader(includeIndianSuggestions(includeMusicArrivals(data)),(await loadCreatorProfiles()).singers);revision=rev;
    }
    checkAt=Date.now()+30000;return reader;
  })().finally(()=>{pending=undefined;});
  return pending;
}

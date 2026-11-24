import { readFile, open, stat } from "node:fs/promises";
import {createHash} from "node:crypto";
import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import path from "node:path";
import { searchText, TypoSearchIndex } from "./typo-search";
import { TtlLruCache } from "./runtime-cache";
import { compareMusicPopularityYear, matchingMusicArtists } from "./music-search-ranking";
import type { MusicArtist, MusicIndex, MusicTrack } from "./music-types";
import regionalMusic from './data/regional-music-collections.json';

const unzip=promisify(gunzip);
export const suggestFile=path.resolve("public/data/music-suggest-v1.json.gz");
export async function musicSourceStamp() {
  const parts=await Promise.all(["music-artists","hosted-music","melodify-library"].map(async name=>{
    const f=await open(path.resolve("public/data",name+".json"),"r").catch(()=>null);
    if(!f)return "-";
    try{const block=Buffer.alloc(4096),{size}=await f.stat();const {bytesRead}=await f.read(block,0,block.length,0);
      return size+":"+createHash("sha256").update(block.subarray(0,bytesRead)).digest("hex").slice(0,16);
    }finally{await f.close();}
  }));return [...parts, regionalMusic.observedAt].join("|");
}
export function projectMusic(index:Pick<MusicIndex,"tracks"|"artists">, stamp:string, normalize:(t:MusicTrack)=>MusicTrack=t=>t) {
  const tracks=index.tracks.map(normalize).sort((a,b)=>compareMusicPopularityYear(a,b)||Number(!!b.coverUrl)-Number(!!a.coverUrl)||a.title.localeCompare(b.title)).map(t=>{
    const artists=t.artists.map(a=>a.name);
    const names=[...new Set([t.title,t.persianTitle,...t.artists.flatMap(a=>[a.name,a.slug,...a.aliases??[]])].filter(Boolean))];
    const title=searchText([...new Set([t.title,t.persianTitle])].join(" ")), artist=searchText(t.artists.flatMap(a=>[a.name,a.slug,...a.aliases??[]]).join(" "));
    return {id:t.id,name:t.persianTitle||t.title,names,artists,title,artist,text:searchText([t.title,t.persianTitle,t.category,...t.moods??[],...t.artists.flatMap(a=>[a.name,a.slug,...a.aliases??[]])].join(" ")),
      video:t.kind==="video",cover:t.coverUrl,date:t.publishedAt,updated:t.detailCheckedAt??t.publishedAt,folderDate:[t.folder.year,t.folder.month,t.folder.day].filter(Boolean).join("-")};
  });
  const artists=index.artists.map(a=>({slug:a.slug,name:a.name,aliases:a.aliases,coverUrl:a.profileImageUrl||a.coverUrl,trackCount:a.trackCount??a.trackIds.length,playCount:a.playCount,trackIds:[],sourceUrl:"",categories:[]} satisfies MusicArtist));
  return {version:1,stamp,tracks,artists};
}
type Snapshot=ReturnType<typeof projectMusic>;
export function musicSuggestionReader(data:Snapshot) {
  let fuzzy:TypoSearchIndex<Snapshot["tracks"][number]>|undefined;
  function find(query:string,limit:number,includeArtists:boolean) {
    const key=searchText(query);
    let mode:"exact"|"none"|"similar"="exact",matchedQuery=key,corrections:string[]=[];
    let hits=key?data.tracks.filter(t=>t.text.includes(key)):[];
    if(!hits.length && key.length>=3){
      fuzzy??=new TypoSearchIndex(data.tracks.map(t=>({item:t,text:t.text,names:t.names})));
      const result=fuzzy.search(query); hits=result.items; mode=result.mode; matchedQuery=result.matchedQuery; corrections=result.corrections;
    } else if(!hits.length) mode="none";
    const needle=searchText(matchedQuery), buckets:typeof hits[]=[[],[],[],[]];
    for(const t of hits){const b=t.title===needle?0:t.title.startsWith(needle)?1:t.artist.startsWith(needle)?2:3;if(buckets[b].length<limit)buckets[b].push(t);}
    const now=Date.now();
    return {corrections,matchedQuery,mode,artists:includeArtists?matchingMusicArtists(data.artists,matchedQuery).slice(0,4).map(a=>({imdbCode:"artist:"+a.slug,title:a.name,href:"/music/artists/"+encodeURIComponent(a.slug),type:"artist",year:null,posterUrl:a.coverUrl,imdbRating:null,trackCount:a.trackCount})):[],
      items:buckets.flat().slice(0,limit).map(t=>{const age=now-Date.parse(t.date||t.folderDate);return {imdbCode:t.id,title:t.name,year:Number(t.date?.match(/\b(19|20)\d{2}\b/)?.[0])||null,type:t.video?"Music video":"Track",posterUrl:t.cover,imdbRating:null,artists:t.artists,updatedAt:t.updated,isFresh:age>=0&&age<=7*86400000};})};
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
      if(info){try{const file=JSON.parse((await unzip(await readFile(suggestFile))).toString()) as Snapshot;if(file.version===1&&file.stamp===stamp&&file.tracks?.length&&Array.isArray(file.artists))data=file;}catch{/* Fall back to the current catalogue during a failed refresh. */}}
      if(!data){const {loadMusicArtistIndex,normalizeMusicTrack}=await import("./music");data=projectMusic(await loadMusicArtistIndex(),stamp,normalizeMusicTrack);}
      reader=musicSuggestionReader(data);revision=rev;
    }
    checkAt=Date.now()+30000;return reader;
  })().finally(()=>{pending=undefined;});
  return pending;
}

// Stage a bounded incremental release from publisher reader output. Never
// rewrite the large, live LFS archives or turn an empty feed into deletions.
import {readFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {applyCurrentMusicReleases} from '../lib/current-music-release';
import {loadVodSearchIndex} from '../lib/vod-index';
import {mergeCurrentVideoRelease} from '../lib/current-video-release';
import {combineVideoSources} from './prepare-release-bundle.mjs';
import {streamVodArchiveItems} from './vod-json-stream.mjs';
import {alternativeMediaKey,sourceLinkExpiry} from '../lib/alternative-source-links.mjs';
import {writeJsonAtomic} from './atomic-json.mjs';
import type {VodItem} from '../lib/types';
import type {MusicTrack} from '../lib/music-types';
const day=process.argv[2];
if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Expected review date YYYY-MM-DD');
const base=path.join('.media-cache','refresh-'+day), stage=path.join(base,'staging');
const read=async(file:string)=>{try{return JSON.parse(await readFile(file,'utf8'))}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e}};
await mkdir(base,{recursive:true});
const known=await loadVodSearchIndex();
await writeJsonAtomic(path.join(base,'video-baseline.json'),{items:known.items.map(i=>({id:i.id,imdbCode:i.imdbCode,title:i.title,year:i.year,type:i.type}))});
const incoming=combineVideoSources((await Promise.all(['public-vod/source','vod-sync/curated-vod-source','vod-sync/f2my-source','vod-sync/series-feed'].map(f=>read(path.join(stage,'.media-cache',f+'.json'))))).filter(Boolean)) as VodItem[];
const byId=new Map(incoming.map(i=>[i.imdbCode||i.id,i])), selected:VodItem[]=[];
function compare(id:string,old:VodItem|null){
  const next=byId.get(id);if(!next)return;byId.delete(id);
  const current=mergeCurrentVideoRelease(old,id);
  const urls=new Map(current?.links.map(l=>[alternativeMediaKey(l)||l.url,l]));
  const links=next.links.filter(l=>{const before=urls.get(alternativeMediaKey(l)||l.url);return sourceLinkExpiry(l)>Date.now() && (!before || (before.url!==l.url && sourceLinkExpiry(before)<=sourceLinkExpiry(l)))});
  if(links.length)selected.push({...next,links});
}
await streamVodArchiveItems('public/data/vod-catalog.json',(i:VodItem)=>{if(byId.has(i.imdbCode||i.id))compare(i.imdbCode||i.id,i)});
for(const id of byId.keys())compare(id,null);
await writeJsonAtomic(path.join(base,'video-delta.json'),{items:selected});
const music=applyCurrentMusicReleases(await read('public/data/music-index.json'));
await writeJsonAtomic(path.join(base,'music-baseline.json'),music);
const urls=new Set(music.tracks.flatMap(t=>t.sources.map(s=>s.url)));
const fresh=new Map<string,MusicTrack>();
for(const file of ['roz-source.json',...['musics-fa','worldofmusic','persian-classics','aftab-foreign','remiixbaz','meloobit'].map(s=>'.media-cache/music/'+s+'-source.json')]){
  const data=await read(path.join(stage,file)),tracks:MusicTrack[]=data?.tracks||data||[];
  for(const t of tracks.filter(t=>t.sources?.some(s=>!urls.has(s.url))).slice(0,60))fresh.set(t.id,t);
}
await writeJsonAtomic(path.join(base,'music-delta.json'),{tracks:[...fresh.values()]});
await writeJsonAtomic(path.join(base,'inputs.json'),{video:['video-delta.json'],music:['music-delta.json']});
console.log({incoming:incoming.length,videoChanged:selected.length,musicCandidates:fresh.size});

import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {verifyMusicSources} from './prepare-release-bundle.mjs';
import {writeJsonAtomic} from './atomic-json.mjs';
const directory='lib/data/';
const {playlists}=JSON.parse(await readFile(directory+'listening-room.json','utf8'));
const tracks=new Map(JSON.parse(gunzipSync(await readFile(directory+'listening-room-tracks.json.gz'))).map(t=>[t.id,t]));
const openers=playlists.map(p=>tracks.get(p.trackIds[0]));
const cacheFile='.media-cache/listening-room-check/opener-checks.json';
const old=await readFile(cacheFile,'utf8').then(JSON.parse).catch(()=>({media:[]}));
const previous=new Map(old.media.filter(c=>c.available && Date.now()-Date.parse(c.checkedAt)<86400000).map(c=>[c.url,c]));
function withChecks(t){return {...t,sources:t.sources.map(s=>previous.has(s.url)?{...s,...previous.get(s.url)}:s)}}
const result=await verifyMusicSources(openers.map(withChecks),{workers:3,gapMs:450,timeoutMs:6000});
const available=new Set(result.tracks.map(t=>t.id));
const verified=Object.fromEntries(playlists.filter(p=>available.has(p.trackIds[0])).map(p=>[p.id,p.trackIds[0]]));
if(process.argv.includes('--select')){
  for(const offset of [1,2,3,4,5]){
    const missing=playlists.filter(p=>!verified[p.id]);if(!missing.length)break;
    const batch=await verifyMusicSources(missing.map(p=>withChecks(tracks.get(p.trackIds[offset]))),{workers:2,gapMs:650,timeoutMs:9000});
    const ids=new Set(batch.tracks.map(t=>t.id));result.checks.push(...batch.checks);
    for(const p of missing)if(ids.has(p.trackIds[offset]))verified[p.id]=p.trackIds[offset];
  }
  // Keep only confirmed members. A transient network failure must not erase
  // a previously approved opener for a still-identical playlist.
  const file=directory+'listening-room-openers.json';
  const prior=await readFile(file,'utf8').then(JSON.parse).catch(()=>({}));
  await writeJsonAtomic(file,Object.fromEntries(playlists.map(p=>[p.id,verified[p.id]||prior[p.id]]).filter(([id,t])=>playlists.find(p=>p.id===id)?.trackIds.includes(t))));
}
const checks=playlists.map(p=>({id:p.id,opener:verified[p.id]||p.trackIds[0],available:Boolean(verified[p.id])}));
await writeJsonAtomic(cacheFile,{checkedAt:new Date().toISOString(),checks,media:result.checks});
console.log(JSON.stringify({editions:checks.length,verified:checks.filter(c=>c.available).length,mediaResponses:result.checks.length}));

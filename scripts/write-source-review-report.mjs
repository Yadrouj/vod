import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {writeJsonAtomic} from './atomic-json.mjs';
const day=process.argv.find(a=>a.startsWith('--date='))?.slice(7);
if(!/^\d{4}-\d{2}-\d{2}$/.test(day||''))throw Error('Use --date=YYYY-MM-DD');
const root='.media-cache/refresh-'+day;
const read=async(f,fallback)=>{try{return JSON.parse(await readFile(path.join(root,f),'utf8'));}catch{return fallback;}};
const run=await read('source-review.json',{sources:[]}),selection=await read('selection.json',{}),batch=await read('summary.json',null);
// The raw archive intentionally lags small shipped overlays. Don't count an
// earlier shipped addition as new just because it isn't in the large file yet.
for(const kind of ['vod','music']){
  const file='lib/data/media-refresh-'+day+'-'+kind+'.json';
  let fresh;try{fresh=JSON.parse(await readFile(file,'utf8'));}catch{continue;}
  const known=new Set(),media=new Set();
  for(const old of await readdir('lib/data')){
    if(!/^media-refresh-\d{4}-\d{2}-\d{2}-/.test(old)||!old.endsWith('-'+kind+'.json')||old===path.basename(file))continue;
    const data=JSON.parse(await readFile('lib/data/'+old,'utf8'));
    for(const row of data.items||data.tracks||[]){known.add(row.imdbCode||row.id);for(const id of row.idAliases||[])known.add(id);for(const s of row.sources||[])media.add(s.url);}
  }
  if(kind==='vod'){
    fresh.newTitleIds=fresh.newTitleIds.filter(id=>!known.has(id));
    if(batch)batch.video.newTitles=fresh.newTitleIds.length;
  }else{
    const byId=new Map(fresh.tracks.map(t=>[t.id,t]));
    fresh.newTrackIds=fresh.newTrackIds.filter(id=>!known.has(id)&&!byId.get(id)?.sources.some(s=>media.has(s.url)));
    if(batch){batch.music.added=fresh.newTrackIds.length;batch.music.enriched=fresh.tracks.length-fresh.newTrackIds.length;}
  }
  await writeJsonAtomic(file,fresh);
}
const sources=[];
for(const s of run.sources){
  const provider=await read('public-'+s.id+'/report.json',null),detail=provider?.sources?.[0];
  sources.push({...s,state:detail?.state||(s.timedOut?'partial-or-timeout':s.code!==0?'failed':s.titles||s.tracks?'reviewed':'no-new-records'),
    ...(detail?.errors?.length?{errors:detail.errors.slice(0,3)}:{})});
}
const singer=JSON.parse(await readFile('lib/data/mostafa-javidan.json','utf8'));
await writeJsonAtomic('lib/data/source-review-'+day+'.json',{
  scope:'Incremental latest-listing review, not a full historical scrape or playback test of every film.',
  observedAt:new Date().toISOString(),partial:sources.some(s=>s.state!=='reviewed'),
  sources,selection,release:batch,singer:{name:'مصطفی جاویدان',verifiedTracks:singer.tracks.length,source:'https://musictag.ir/details/23363/'},
  preservation:'Unavailable providers, stale snapshots, and unverified music files do not remove existing records.',
});
console.log(JSON.stringify({attempted:sources.length,publishedBatch:!!batch,singerTracks:singer.tracks.length}));

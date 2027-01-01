/** Incremental, isolated provider review. Never rewrites the live/LFS archives. */
import {spawn} from 'node:child_process';
import {mkdir,readFile,copyFile,open,stat} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeJsonAtomic} from './atomic-json.mjs';
import {PUBLIC_VOD_SOURCES} from './public-vod-sources.mjs';
import {DONYAYE_ARCHIVE_URL} from '../lib/donyaye-link-updates.mjs';

export function sourceReviewTasks(root) {
  const tasks=[],video=[],music=[];
  const add=(id,script,args,env={},output,kind,timeout=180000)=>{
    const input=id==='f2my'?'f2my-source.json':path.relative(root,output).replaceAll('\\','/');
    tasks.push({id,script,args,env,output,kind,timeout,input});
    (kind==='video'?video:music).push(input);
  };
  for(const s of PUBLIC_VOD_SOURCES) {
    const dir=path.join(root,'public-'+s.id);
    add(s.id,'scripts/scrape-public-vod-sources.mjs',[],{
      PUBLIC_VOD_WORK_DIR:dir,PUBLIC_VOD_REVIEW_FILE:path.join(dir,'reviewed.json'),PUBLIC_VOD_SOURCE_IDS:s.id,PUBLIC_VOD_DETAIL_LIMIT:'12',
      PUBLIC_VOD_BUDGET_MS:'80000',PUBLIC_VOD_TIMEOUT_MS:'10000',PUBLIC_VOD_REQUEST_GAP_MS:'900',
    },path.join(dir,'reviewed.json'),'video',100000);
  }
  add('curated','scripts/scrape-curated-vod-sources.mjs',[],{
    CURATED_VOD_OUTPUT:path.join(root,'curated-source.json'),CURATED_VOD_REPORT:path.join(root,'curated-report.json'),
    CURATED_VOD_CACHE:path.join(root,'curated-cache.json'),CURATED_VOD_PAGE_LIMIT:'1',CURATED_VOD_DETAIL_LIMIT:'50',
    CURATED_VOD_CONCURRENCY:'1',CURATED_VOD_RETRIES:'2',CURATED_VOD_TIMEOUT_MS:'10000',CURATED_VOD_REQUEST_GAP_MS:'900',CURATED_VOD_BUDGET_MS:'200000',
  },path.join(root,'curated-source.json'),'video',240000);
  add('moviesho','scripts/scrape-moviesho-source.mjs',['public/data/vod-catalog.json',path.join(root,'moviesho-source.json'),path.join(root,'moviesho-report.json')],{
    MOVIESHO_MOVIE_GROUP_LIMIT:'5',MOVIESHO_SERIES_LIMIT:'8',MOVIESHO_SITE_RETRIES:'2',
    MOVIESHO_TIMEOUT_MS:'8000',MOVIESHO_DIRECTORY_CONCURRENCY:'1',MOVIESHO_SITE_REQUEST_INTERVAL_MS:'900',
  },path.join(root,'moviesho-source.json'),'video');
  add('donyaye-series','scripts/scrape-donyaye-series-feed.mjs',[path.join(root,'series-source.json')],{
    DONYAYE_SERIES_FEED_CACHE:path.join(root,'series-cache.json'),DONYAYE_SERIES_PAGES:'1',
    DONYAYE_SERIES_CONCURRENCY:'1',DONYAYE_SERIES_TIMEOUT_MS:'10000',
  },path.join(root,'series-source.json'),'video',90000);
  add('donyaye-archive','scripts/scrape-vod-archive.mjs',[DONYAYE_ARCHIVE_URL,path.join(root,'donyaye-source.json')],{},path.join(root,'donyaye-source.json'),'video',90000);
  add('f2my','scripts/scrape-f2my-catalog.mjs',['--no-merge','--no-build','--skip-imdb-lookup','--limit=30','--fresh-pages=1','--concurrency=1','--archive-concurrency=1','--stale-hours=1'],{},path.join('.media-cache/vod-sync/f2my-source.json'),'video',240000);
  const cache=path.join(root,'music');
  add('rozmusic','scripts/scrape-rozmusic.mjs',['--pages=2','--video-pages=1','--detail-limit=24','--refresh-listings','--refresh-details-only','--concurrency=1','--delay-ms=900','--timeout-ms=10000','--retries=2'],{
    MUSIC_SOURCE_CACHE_DIR:cache,ROZMUSIC_CACHE_DIR:path.join(root,'roz-cache'),ROZMUSIC_OUTPUT:path.join(root,'roz-source.json'),ROZMUSIC_STATUS_FILE:path.join(root,'roz-status.json'),
  },path.join(root,'roz-source.json'),'music',240000);
  add('musics-fa','scripts/scrape-musics-fa.mjs',['--pages=2','--detail-limit=18','--recent-details-only','--concurrency=1','--delay-ms=900'],{
    MUSICS_FA_OUTPUT:path.join(cache,'musics-fa-source.json'),MUSICS_FA_STATUS_FILE:path.join(root,'musics-fa-status.json'),
  },path.join(cache,'musics-fa-source.json'),'music');
  add('meloobit','scripts/scrape-meloobit.mjs',['--recent-only','--pages=2','--budget-ms=150000'],{
    MELOOBIT_STATE_DIR:cache,MELOOBIT_STATUS_FILE:path.join(root,'meloobit-status.json'),
  },path.join(cache,'meloobit-source.json'),'music');
  for(const [id,script,args,out] of [
    ['worldofmusic','scrape-worldofmusic',['--limit-artists=6','--limit-albums=12','--refresh-artists','--refresh-albums','--concurrency=1','--timeout-ms=8000','--retries=2'],'worldofmusic'],
    ['remiixbaz','scrape-remiixbaz',['--delay-ms=900'],'remiixbaz'],
    ['persian-classics','scrape-persian-classics',[],'persian-classics'],
    ['aftab','scrape-aftab-foreign',['--pages=2'],'aftab-foreign'],
  ])add(id,'scripts/'+script+'.mjs',args,{MUSIC_SOURCE_CACHE_DIR:cache,MUSIC_REVIEW_STATUS_DIR:root},path.join(cache,out+'-source.json'),'music',id==='persian-classics'?240000:180000);
  return {tasks,video,music};
}

async function inspectOutput(task,previous,startedAt,outcome,root) {
  const empty={titles:0,tracks:0};
  if(outcome.timedOut || outcome.code!==0) return {...empty,state:outcome.timedOut?'timeout':'failed'};
  try {
    const current=await stat(task.output);
    if(current.mtimeMs<Date.parse(startedAt)-1000 ||
      (previous && current.mtimeMs===previous.mtimeMs && current.size===previous.size && current.ino===previous.ino)) {
      return {...empty,state:'stale'};
    }
    const snapshot=JSON.parse(await readFile(task.output,'utf8'));
    const records=task.kind==='video'?snapshot?.items:Array.isArray(snapshot)?snapshot:snapshot?.tracks;
    if(!Array.isArray(records)) return {...empty,state:'invalid'};
    let state=records.length?'ready':'empty';
    if(task.env.PUBLIC_VOD_WORK_DIR) {
      const report=JSON.parse(await readFile(path.join(task.env.PUBLIC_VOD_WORK_DIR,'report.json'),'utf8'));
      const source=report.sources.find(s=>s.id===task.id);
      if(!source || Date.parse(report.startedAt)<Date.parse(startedAt)-1000) return {...empty,state:'stale'};
      state=source.state;
      if(!source.titles || ['unavailable','robots-blocked','authentication-required','pending'].includes(state)) return {...empty,state};
    }
    if(task.id==='f2my' && records.length) await copyFile(task.output,path.join(root,task.input));
    return {...empty,state,[task.kind==='video'?'titles':'tracks']:records.length};
  }catch(error){return {...empty,state:error.code==='ENOENT'?'missing':'invalid'};}
}

export async function reviewSources(root,{execute}={}) {
  await mkdir(root,{recursive:true});
  const {tasks}=sourceReviewTasks(root),results=[];
  // A cancelled rerun must not leave yesterday's inputs ready to publish.
  const manifest=path.join(root,'inputs.json');
  await writeJsonAtomic(manifest,{video:[],music:[]});
  let checkpoint=Promise.resolve();
  let cursor=0;
  const run=execute||(async task=>{
    const log=await open(path.join(root,task.id+'.log'),'a');
    try {
      return await new Promise(resolve=>{
        const child=spawn(process.execPath,[task.script,...task.args],{env:{...process.env,...task.env},stdio:['ignore',log.fd,log.fd],windowsHide:true});
        let timedOut=false;
        const timer=setTimeout(()=>{timedOut=true;child.kill();},task.timeout);
        const finish=code=>{clearTimeout(timer);resolve({code,timedOut});};
        child.once('error',()=>finish(-1));child.once('exit',finish);
      });
    } finally {await log.close();}
  });
  await Promise.all(Array.from({length:2},async()=>{
    while(cursor<tasks.length) {
      const task=tasks[cursor++],startedAt=new Date().toISOString();
      console.log(JSON.stringify({source:task.id,state:'reviewing'}));
      const previous=await stat(task.output).catch(()=>null);
      let outcome;
      try {outcome=await run(task);} catch {outcome={code:-1,timedOut:false};}
      const inspected=await inspectOutput(task,previous,startedAt,outcome,root);
      const result={id:task.id,startedAt,finishedAt:new Date().toISOString(),...outcome,...inspected};
      results.push(result);
      const snapshot=[...results];
      checkpoint=checkpoint.then(()=>writeJsonAtomic(path.join(root,'source-review.json'),{scope:'incremental latest listings, not a full historical re-crawl',sources:snapshot}));
      await checkpoint;
      console.log(JSON.stringify(result));
    }
  }));
  const ready=new Set(results.filter(r=>r.titles||r.tracks).map(r=>r.id));
  const inputs=kind=>tasks.filter(t=>t.kind===kind && ready.has(t.id)).map(t=>t.input);
  await writeJsonAtomic(manifest,{video:inputs('video'),music:inputs('music')});
  return results;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const day=process.argv.find(a=>a.startsWith('--date='))?.slice(7);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day||''))throw Error('Use --date=YYYY-MM-DD');
  reviewSources('.media-cache/refresh-'+day).catch(e=>{console.error(e);process.exitCode=1;});
}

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
    tasks.push({id,script,args,env,output,kind,timeout});
    if(output&&kind==='video')video.push(path.relative(root,output).replaceAll('\\','/'));
    if(output&&kind==='music')music.push(path.relative(root,output).replaceAll('\\','/'));
  };
  for(const s of PUBLIC_VOD_SOURCES) {
    const dir=path.join(root,'public-'+s.id);
    add(s.id,'scripts/scrape-public-vod-sources.mjs',[],{
      PUBLIC_VOD_WORK_DIR:dir,PUBLIC_VOD_SOURCE_IDS:s.id,PUBLIC_VOD_DETAIL_LIMIT:'12',
      PUBLIC_VOD_BUDGET_MS:'80000',PUBLIC_VOD_TIMEOUT_MS:'10000',PUBLIC_VOD_REQUEST_GAP_MS:'900',
    },path.join(dir,'source.json'),'video',100000);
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
  // F2MY has a checkpointed legacy output; copy its completed result into this run.
  video[video.length-1]='f2my-source.json';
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
  ])add(id,'scripts/'+script+'.mjs',args,{MUSIC_SOURCE_CACHE_DIR:cache},path.join(cache,out+'-source.json'),'music');
  return {tasks,video,music};
}

export async function reviewSources(root,{execute}={}) {
  await mkdir(root,{recursive:true});
  const {tasks,video,music}=sourceReviewTasks(root),results=[];
  let checkpoint=Promise.resolve();
  let cursor=0;
  const run=execute||((task)=>new Promise(async resolve=>{
    const log=await open(path.join(root,task.id+'.log'),'a');
    const child=spawn(process.execPath,[task.script,...task.args],{env:{...process.env,...task.env},stdio:['ignore',log.fd,log.fd],windowsHide:true});
    let timedOut=false;
    const timer=setTimeout(()=>{timedOut=true;child.kill();},task.timeout);
    let finished=false;
    const finish=async code=>{if(finished)return;finished=true;clearTimeout(timer);await log.close();resolve({code,timedOut});};
    child.once('error',()=>finish(-1));child.once('exit',code=>finish(code));
  }));
  await Promise.all(Array.from({length:2},async()=>{
    while(cursor<tasks.length) {
      const task=tasks[cursor++],startedAt=new Date().toISOString();
      console.log(JSON.stringify({source:task.id,state:'reviewing'}));
      const outcome=await run(task);
      let titles=0,tracks=0;
      try {
        if((await stat(task.output)).mtimeMs<Date.parse(startedAt)-1000)throw Error('Stale source output');
        const snapshot=JSON.parse(await readFile(task.output,'utf8'));
        if(task.id==='f2my')await copyFile(task.output,path.join(root,'f2my-source.json'));
        titles=snapshot.items?.length||0;tracks=Array.isArray(snapshot)?snapshot.length:snapshot.tracks?.length||0;
      }catch{/* Failed providers never remove earlier published records. */}
      const result={id:task.id,startedAt,finishedAt:new Date().toISOString(),...outcome,titles,tracks};
      results.push(result);
      const snapshot=[...results];
      checkpoint=checkpoint.then(()=>writeJsonAtomic(path.join(root,'source-review.json'),{scope:'incremental latest listings, not a full historical re-crawl',sources:snapshot}));
      await checkpoint;
      console.log(JSON.stringify(result));
    }
  }));
  await writeJsonAtomic(path.join(root,'inputs.json'),{video,music});
  return results;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const day=process.argv.find(a=>a.startsWith('--date='))?.slice(7);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day||''))throw Error('Use --date=YYYY-MM-DD');
  reviewSources('.media-cache/refresh-'+day).catch(e=>{console.error(e);process.exitCode=1;});
}

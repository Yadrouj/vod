import test from 'node:test';
import assert from 'node:assert/strict';
import {nextEpisodeIndex,nearEpisodeEnd,prefetchEpisodePrefix,NEXT_EPISODE_PREFETCH_BYTES,trailerAt} from '../../lib/next-episode';
import type {VodLink} from '../../lib/types';
const file=(season:number,episode:number,group='SoftSub',quality='720p',sourceProvider='moviesho'):VodLink=>({season,episode,group,quality,sourceProvider,url:`https://media.example/${season}/${episode}/${group}/${quality}.mp4`,label:'file',size:null,release:null});
test('only marked trailers have a seek boundary; preview captions are hints, not timestamps',()=>{
  const detect=(text:string,kind='chapters',time=935,startTime=930,endTime=970)=>
    trailerAt([{mode:'hidden',kind,cues:[{text,startTime,endTime}]}] as unknown as TextTrack[],time,1000);
  assert.deepEqual(detect('Trailer'),{end:970});
  assert.deepEqual(detect('پیش‌نمایش قسمت بعد'),{end:970});
  assert.deepEqual(detect('Next time on Modern Family…','subtitles',945,930,934),{end:null});
  assert.deepEqual(detect('در قسمت بعد خواهید دید','captions'),{end:null});
  assert.equal(detect('Trailer','chapters',975),null);
  assert.equal(detect('Trailer','chapters',520,500,550),null);
  assert.equal(detect('I saw a trailer','subtitles'),null);
  assert.equal(detect('Next time on vacation','subtitles',925),null);
  assert.equal(detect('Trailer','chapters',935,930,Infinity),null);
});
test('next episode is chronological, preserves edition/quality/provider, and crosses seasons only after their last available episode',()=>{
  const active=file(1,1),sources=[file(2,1),file(1,2,'Dubbed'),file(1,1),file(1,2,'SoftSub','1080p'),file(1,2),file(1,2,'SoftSub','720p','f2my')];
  assert.equal(nextEpisodeIndex(sources,active),4);
  assert.equal(nextEpisodeIndex(sources,file(1,2)),0);
  assert.equal(nextEpisodeIndex(sources,file(2,1)),-1);
  assert.equal(nextEpisodeIndex(sources,{...active,season:null}),-1);
  assert.equal(nextEpisodeIndex([file(0,99),file(1,3)],active),1);
  assert.equal(nextEpisodeIndex([file(1,1)],active),-1);
});
test('up-next windows require a finite real duration and never trigger at the start',()=>{
  assert.equal(nearEpisodeEnd(99,100),true);assert.equal(nearEpisodeEnd(10,100),false);
  assert.equal(nearEpisodeEnd(50,100,60),false);assert.equal(nearEpisodeEnd(85,100,60),true);
  for(const duration of [0,NaN,Infinity,15])assert.equal(nearEpisodeEnd(10,duration),false);
  assert.equal(nearEpisodeEnd(110,100),false);
});
test('warmup is a bounded credential-free range request and cancels ignored ranges or HTML',async()=>{
  let init:RequestInit|undefined,cancelled=0;
  const fetcher=(async(_url,options)=>{init=options;return new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(NEXT_EPISODE_PREFETCH_BYTES));},cancel(){cancelled++;}}),{status:206,headers:{'content-type':'video/mp4','content-range':`bytes 0-${NEXT_EPISODE_PREFETCH_BYTES-1}/9999999`}});}) as typeof fetch;
  assert.equal(await prefetchEpisodePrefix('https://media.example/next.mp4',new AbortController().signal,fetcher),true);
  assert.equal((init!.headers as Record<string,string>).Range,'bytes=0-524287');assert.equal(init!.credentials,'omit');assert.equal(init!.cache,'force-cache');assert.equal(cancelled,1);
  for(const status of [200,403,410])assert.equal(await prefetchEpisodePrefix('https://media.example/next.mp4',new AbortController().signal,(async()=>new Response('ignored',{status})) as typeof fetch),false);
  assert.equal(await prefetchEpisodePrefix('https://media.example/next.mp4',new AbortController().signal,(async()=>new Response('<html>',{status:206,headers:{'content-type':'text/html','content-range':'bytes 0-5/6'}})) as typeof fetch),false);
  assert.equal(await prefetchEpisodePrefix('https://user:pass@media.example/next.mp4',new AbortController().signal,fetcher),false);
});

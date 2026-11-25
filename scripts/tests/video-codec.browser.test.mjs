import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const origin=process.env.APPS_TEST_ORIGIN;
test('unsupported codecs and audio-only playback recover within the requested episode without reloading',{
 skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:150000,
},async()=>{
 const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
 const browser=await chromium.launch({channel:'chrome'});
 const mp4=await readFile(new URL('./fixtures/player-video.mp4',import.meta.url));
 const wav=Buffer.alloc(44+16000*30);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
 wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
 const bad='https://dls2.aparatchi-dlcenter.top/DonyayeSerial/series/Modern.Family/Soft.Sub/S01/1080p.x265.10bit.BluRay/Modern.Family.S01E05.1080p.x265.10bit.BluRay.Joy.Soft.Sub.DonyayeSerial.mkv';
 try{for(const width of [390,1280])for(const mode of ['unsupported','audio-only']){
  const page=await browser.newPage({viewport:{width,height:850},hasTouch:width<760,isMobile:width<760,serviceWorkers:'block'});
  const requests=[];let documents=0;
  await page.addInitScript(({mode,bad})=>{
   const old=HTMLMediaElement.prototype.canPlayType;
   HTMLMediaElement.prototype.canPlayType=function(type){return type.includes('hvc1')?mode==='unsupported'?'':'probably':old.call(this,type);};
   if(mode==='unsupported')localStorage.setItem('sarvnema_progress',JSON.stringify({[bad]:{title:'Modern Family',itemId:'tt1442437',url:bad,time:7,at:Date.now()}}));
  },{mode,bad});
  await page.route('**/*',r=>{
   if(r.request().isNavigationRequest())documents++;
   if(r.request().resourceType()==='media'){
    const url=r.request().url();requests.push(url);
    const audio=/x265|10bit/i.test(url),body=audio?wav:mp4;
    const range=r.request().headers().range?.match(/^bytes=(\d+)-(\d*)$/);
    const start=range?Number(range[1]):0,end=range&&range[2]?Math.min(Number(range[2]),body.length-1):body.length-1;
    return r.fulfill({status:range?206:200,contentType:audio?'audio/wav':'video/mp4',body:body.subarray(start,end+1),headers:{'accept-ranges':'bytes',...(range?{'content-range':`bytes ${start}-${end}/${body.length}`}:{})}});
   }
   return r.request().resourceType()==='image'||new URL(r.request().url()).origin!==origin?r.abort():r.continue();
  });
  await page.goto(origin+'/watch/tt1442437?resume='+encodeURIComponent(bad),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('video.player')?.readyState>=2);
  if(mode==='audio-only'){
   assert.match(await page.locator('video.player').getAttribute('src'),/x265/);
   await page.locator('[data-player-center]:visible').click();
   if(width===390){
    await page.evaluate(()=>{const spacer=document.createElement('div');spacer.style.height='5000px';document.body.append(spacer);window.scrollTo(0,4000);});
    await page.waitForTimeout(5000);
    assert.match(await page.locator('video.player').getAttribute('src'),/x265/,'offscreen playback is not treated as a decode failure');
    await page.evaluate(()=>window.scrollTo(0,0));
   }
  }
  await page.waitForFunction(()=>{const v=document.querySelector('video.player');return v?.src.includes('720p')&&v.videoWidth>0;},null,{timeout:20000});
  const selected=await page.locator('video.player').getAttribute('src');
  assert.match(selected,/S01E05/);assert.doesNotMatch(selected,/Dubbed|HardSub/i);
  assert.equal(documents,1);
  if(mode==='unsupported'){
   assert.equal(requests.some(url=>/x265|10bit/i.test(url)),false);
   await page.waitForFunction(()=>document.querySelector('video.player')?.currentTime>=6,null,{timeout:3000}).catch(async error=>{
    throw new Error('Preflight progress: '+JSON.stringify(await page.locator('video.player').evaluate(v=>({time:v.currentTime,src:v.src,progress:localStorage.getItem('sarvnema_progress')}))),{cause:error});
   });
   await page.locator('[data-settings-trigger]:visible').first().click();
   await page.getByRole('button',{name:/کیفیت و منبع|Quality & source/}).first().click();
   const picker=page.locator('[data-player-editions]:visible');await picker.waitFor();
   await picker.locator('[data-edition-qualities] button').filter({hasText:'1080p'}).click();
   assert.ok((await picker.textContent()).includes('10-bit'));
   await page.getByRole('button',{name:/^شروع پخش$|^Start playback$/}).click();
   await page.waitForFunction(()=>{const v=document.querySelector('video.player');return v&&!v.paused&&v.src.includes('720p');});
   assert.equal(requests.some(url=>/x265|10bit/i.test(url)),false,'confirming unsupported quality keeps a playable version, not a stuck play button');
  }
  else {
   await page.waitForFunction(()=>{const v=document.querySelector('video.player');return v&&!v.paused&&v.currentTime>=2&&v.getVideoPlaybackQuality().totalVideoFrames>0;});
   assert.ok(await page.locator('video.player').evaluate(v=>v.currentTime>=2),'source fallback retains progress');
  }
  assert.equal(await page.locator('[data-player-recovery]').count(),0);
  await page.close();
 }}finally{await browser.close();}
});

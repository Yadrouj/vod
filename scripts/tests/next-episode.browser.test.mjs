import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const origin=process.env.APPS_TEST_ORIGIN;
test('series up-next countdown, cancel, preference and bounded warmup on desktop and mobile',{skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:240000},async()=>{
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'}),bytes=await readFile(new URL('./fixtures/player-video.mp4',import.meta.url));
  try{for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:'block',isMobile:width<760,hasTouch:width<760});
    const errors=[],warmups=[];let navigations=0;
    const media=page.locator('video.player:visible');
    await page.addInitScript(()=>{window.__warmRequests=[];const original=window.fetch;window.fetch=function(input,init){if(init?.headers?.Range)window.__warmRequests.push({url:String(input),range:init.headers.Range});return original.call(this,input,init);};});
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());if(req.isNavigationRequest())navigations++;
      if(req.resourceType()==='image'&&url.pathname.startsWith('/api/episode-image/'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"/>'});
      if(req.resourceType()==='media'||/\.(mkv|mp4)(?:\?|$)/i.test(url.href)){
        const range=req.headers().range,match=range?.match(/^bytes=(\d+)-(\d*)$/),start=Number(match?.[1]||0),end=Math.min(Number(match?.[2]||bytes.length-1),bytes.length-1);
        if(req.resourceType()==='fetch')warmups.push({url:url.href,range});
        return route.fulfill({status:match?206:200,body:bytes.subarray(start,end+1),contentType:'video/mp4',headers:{'accept-ranges':'bytes','access-control-allow-origin':'*','access-control-expose-headers':'Content-Range',...(match?{'content-range':`bytes ${start}-${end}/${bytes.length}`}:{})}});
      }
      if(req.resourceType()==='image'||url.origin!==origin)return route.abort();
      return route.continue();
    });
    const ready=()=>page.waitForFunction(()=>[...document.querySelectorAll('video.player')].some(v=>v.getBoundingClientRect().width&&v.readyState>=2));
    await page.goto(origin+'/watch/tt1442437',{waitUntil:'domcontentloaded',timeout:90000});await page.bringToFront();await ready();
    const before=await media.getAttribute('src');
    await media.evaluate(v=>{
      const chapters=v.addTextTrack('chapters');
      chapters.addCue(new VTTCue(Math.max(v.duration*.8,v.duration-4),v.duration,'Trailer'));
    });
    await page.locator('[data-player-center]:visible').click();
    await media.evaluate(v=>{v.currentTime=v.duration-3;v.dispatchEvent(new Event('timeupdate'));});
    await page.locator('[data-next-episode]').waitFor();await page.waitForTimeout(250);
    const card=page.locator('[data-next-episode]');
    await card.getByText(/رد کردن و پخش بعدی|Skip preview/).waitFor();
    await card.getByText('The Bicycle Thief',{exact:true}).waitFor();
    assert.match(await card.locator('p').innerText(),/Phil is determined/);
    assert.match(await card.locator('img').getAttribute('src'),/tt1442437\/1\/2$/);
    const bounds=await card.boundingBox(),frame=await media.boundingBox();
    assert.ok(bounds.y>=frame.y-1&&bounds.y+bounds.height<=frame.y+frame.height+1,JSON.stringify({width,bounds,frame}));
    const initialWarm=await page.evaluate(()=>({requests:window.__warmRequests,media:[...document.querySelectorAll('video.player')].filter(v=>v.getBoundingClientRect().width).map(v=>({time:v.currentTime,duration:v.duration,paused:v.paused})),card:document.querySelector('[data-next-episode]')?.textContent}));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(width===390){
      await page.locator('[data-next-episode] button[aria-label]').click();
      await page.waitForTimeout(8500);assert.equal(await media.getAttribute('src'),before);
      await page.reload({waitUntil:'domcontentloaded'});await page.bringToFront();await ready();
      await page.locator('[data-player-center]:visible').click();
      await media.evaluate(v=>{v.currentTime=v.duration-3;v.dispatchEvent(new Event('timeupdate'));});
    }
    await page.waitForFunction(before=>[...document.querySelectorAll('video.player')].some(v=>v.getBoundingClientRect().width&&v.getAttribute('src')!==before),before,{timeout:20000});
    await page.waitForFunction(()=>[...document.querySelectorAll('video.player')].some(v=>v.getBoundingClientRect().width&&v.readyState>=2&&!v.paused&&v.currentTime<7));
    const next=await media.getAttribute('src');assert.notEqual(next,before);
    const attempted=await page.evaluate(()=>({requests:window.__warmRequests,visible:document.visibilityState,saveData:navigator.connection?.saveData,type:navigator.connection?.effectiveType}));
    assert.ok(warmups.some(r=>r.range==='bytes=0-524287')||attempted.requests.some(r=>r.range==='bytes=0-524287')||initialWarm.requests.some(r=>r.range==='bytes=0-524287'),JSON.stringify({warmups,attempted,initialWarm}));
    await media.evaluate(v=>{v.currentTime=v.duration-3;v.dispatchEvent(new Event('timeupdate'));});
    const toggle=page.locator('[data-next-episode] input');await toggle.waitFor();await toggle.uncheck({timeout:3500});
    assert.equal(await page.evaluate(()=>localStorage.getItem('sarvnema-autoplay-next')),'off','toggle persists before playback ends at width '+width);
    await page.waitForTimeout(8500);
    assert.equal(await media.getAttribute('src'),next);assert.equal(await page.evaluate(()=>localStorage.getItem('sarvnema-autoplay-next')),'off');
    assert.equal(navigations,width===390?2:1);assert.deepEqual(errors,[]);await page.close();
  }}finally{await browser.close();}
});

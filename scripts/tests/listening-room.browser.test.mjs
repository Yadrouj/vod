import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
const origin=process.env.APPS_TEST_ORIGIN, modulePath=process.env.PLAYWRIGHT_MODULE;
test('pick an edition by mood, open its real queue and filter a track on desktop and mobile',{skip:!origin||!modulePath,timeout:240000},async()=>{
  assert.ok(['localhost','127.0.0.1'].includes(new URL(origin).hostname));
  const {chromium}=await import(pathToFileURL(modulePath).href);
  const browser=await chromium.launch({channel:'chrome'});
  await mkdir('.media-cache/listening-room-check',{recursive:true});
  try{for(const width of [390,1440]){
    const p=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block',isMobile:width<500,hasTouch:width<500});
    await p.route('**/*',r=>new URL(r.request().url()).origin!==origin||['media','image'].includes(r.request().resourceType())?r.abort():r.continue());
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(origin+'/music',{waitUntil:'domcontentloaded'});
    const room=p.locator('section[aria-label="اتاق شنیدن"]');await room.waitFor();
    assert.equal(await room.locator('a[href^="/music/collections/room-"]').count(),5);
    await p.screenshot({path:'.media-cache/listening-room-check/home-'+width+'.png'});
    await room.getByRole('link',{name:'مسیر',exact:true}).click();
    await p.waitForURL('**/music/collections?room=1&mood=*');
    const pick=p.locator('a[href="/music/collections/room-bridge"]');
    await pick.waitFor();assert.equal(await p.locator('a[href^="/music/collections/room-"]').count(),10);
    await pick.click();const queue=p.locator('#artist-tracks ol li');await queue.first().waitFor();
    assert.equal(await queue.count(),50);
    await p.getByRole('textbox',{name:'جستجو در قطعه‌ها'}).fill('محسن');
    await p.waitForFunction(()=>document.querySelectorAll('#artist-tracks ol li').length<50);assert.ok(await queue.count()>0);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.deepEqual(errors,[]);await p.close();
  }}finally{await browser.close()}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const origin=process.env.APPS_TEST_ORIGIN;
test('uploaded new item has its supplied cover and plays the original MP3 without a provider relay',
  {skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:120000},async()=>{
    const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
    const bundle=JSON.parse(await readFile('lib/data/music-upload-2026-12-05.json','utf8'));
    const track=bundle.tracks[0],browser=await chromium.launch({channel:'chrome'});
    try{
      const page=await browser.newPage({viewport:{width:393,height:852},serviceWorkers:'block'});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        return url.origin!==origin?route.abort():route.continue();
      });
      await page.goto(origin+'/music',{waitUntil:'domcontentloaded'});
      const link=page.locator('a[href="/music/'+track.id+'"]');
      assert.ok(await link.count()>0,'new recording appears on music landing');
      await page.goto(origin+'/music/'+track.id,{waitUntil:'domcontentloaded'});
      const audio=page.locator('audio[data-analytics-media="audio"]').first();
      await audio.waitFor({state:'attached'});
      await page.waitForFunction(()=>[...document.querySelectorAll('audio')].some(a=>a.readyState>=2),null,{timeout:30000});
      await audio.evaluate(a=>a.play());
      await page.waitForFunction(()=>[...document.querySelectorAll('audio')].some(a=>!a.paused&&a.currentTime>0.05),null,{timeout:20000});
      const result=await audio.evaluate(a=>({duration:a.duration,time:a.currentTime,paused:a.paused,src:a.currentSrc}));
      assert.ok(result.duration>30&&result.time>0&&!result.paused,JSON.stringify(result));
      assert.ok(result.src.startsWith(origin+'/media/music/uploads/'),result.src);
      assert.equal(await page.locator('h1').first().innerText(),track.persianTitle);
      assert.ok(await page.locator('img[src*="khodahafez-ey-javani-cover"],[style*="khodahafez-ey-javani-cover"]').count()>0,'supplied cover is used');
    }finally{await browser.close();}
  });

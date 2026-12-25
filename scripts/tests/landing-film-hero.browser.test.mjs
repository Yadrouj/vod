import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const origin=process.env.APPS_TEST_ORIGIN;
test('landing features only three or four films, with sharp desktop art and working mobile/desktop navigation',{
 skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:180000,
},async()=>{
 assert.ok(['127.0.0.1','localhost'].includes(new URL(origin).hostname));
 const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
 const browser=await chromium.launch({channel:'chrome'});
 try{for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:900},isMobile:width<600,hasTouch:width<600,serviceWorkers:'block'});
  await page.route('**/*',route=>{
   const request=route.request(),url=new URL(request.url());
   if(request.resourceType()==='media'||url.origin!==origin)return route.abort();
   if(request.resourceType()==='image'&&!url.pathname.startsWith('/media/hero/'))return route.abort();
   return route.continue();
  });
  const response=await page.goto(origin,{waitUntil:'domcontentloaded',timeout:120000});
  assert.equal(response.status(),200);
  const hero=page.locator('[data-cinema-hero]');await hero.waitFor({timeout:120000});
  // Stop automatic rotation so title/metadata assertions are deterministic.
  await hero.getByRole('button',{name:/چرخش خودکار|Automatic rotation/}).click();
  const total=Number(await hero.getAttribute('data-featured-count'));
  assert.ok(total>=3&&total<=4);
  const ids=new Set();
  for(let i=0;i<total;i++){
   const play=hero.locator('[data-hero-actions] a').first();
   const href=await play.getAttribute('href');assert.match(href,/^\/watch\//);ids.add(href);
   assert.ok((await hero.locator('h2').textContent()).trim());
   // When the chart is stale the carousel deliberately uses editorial picks.
   const chart = await hero.locator('a[href*="imdb.com/chart/"]').count();
   assert.match(await hero.textContent(), chart
     ? /آخرین ترند ثبت‌شده|ترند روز|Latest recorded IMDb trend|Trending today/
     : /برای تماشای بعدی شما|Your next great watch/);
   if(width>600){
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-cinema-hero] img')].some(img=>img.complete&&img.naturalWidth>=1920));
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await hero.getByRole('button',{name:/عنوان بعدی|Next title/}).click();
  }
  assert.equal(ids.size,total,'each slide is a different film');
  await page.close();
 }}finally{await browser.close();}
});

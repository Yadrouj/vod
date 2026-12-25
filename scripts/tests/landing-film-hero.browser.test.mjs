import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const origin=process.env.APPS_TEST_ORIGIN;
test('landing opens with the new series, an Indian pick and an Iranian classic on mobile and desktop',{
 skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:180000,
},async()=>{
 assert.ok(['127.0.0.1','localhost'].includes(new URL(origin).hostname));
 const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
 const browser=await chromium.launch({channel:'chrome'});
 try{for(const [width,locale] of [[390,'fa'],[390,'hi'],[1440,'en'],[1440,'fa']]){
  const page=await browser.newPage({viewport:{width,height:900},isMobile:width<600,hasTouch:width<600,serviceWorkers:'block',reducedMotion:'reduce'});
  await page.context().addCookies([{name:'vod_locale',value:locale,url:origin}]);
  await page.route('**/*',route=>{
   const request=route.request(),url=new URL(request.url());
   if(request.resourceType()==='media'||url.origin!==origin||url.pathname==='/api/analytics')return route.abort();
   if(request.resourceType()==='image'&&!url.pathname.startsWith('/media/hero/'))return route.abort();
   return route.continue();
  });
  const response=await page.goto(origin,{waitUntil:'domcontentloaded',timeout:120000});
  assert.equal(response.status(),200);
  const hero=page.locator('[data-cinema-hero]:visible');await hero.waitFor({timeout:120000});
  // Stop automatic rotation so title/metadata assertions are deterministic.
  await hero.getByRole('button',{name:/چرخش خودکار|Automatic rotation|फ़िल्में अपने आप बदलें/}).click();
  const total=Number(await hero.getAttribute('data-featured-count'));
  assert.ok(total>=3&&total<=4);
  const ids=new Set();
  const expected=['/tt13918446#downloads','/watch/tt23849204','/watch/old-iranian-1348046'];
  const featureNames=['premiere','india','classics'];
  const initialHeight=(await hero.boundingBox()).height;
  for(let i=0;i<total;i++){
   const play=hero.locator('[data-hero-actions] a').first();
   const href=await play.getAttribute('href');
   if(i<expected.length) assert.equal(href,expected[i]);
   else assert.match(href,/^\/watch\//);
   ids.add(href);
   assert.ok((await hero.locator('h2').textContent()).trim());
   if (i<expected.length) {
    assert.equal(await hero.locator('a[href*="imdb.com/chart/"]').count(),0);
    const image=hero.locator('[data-feature="'+featureNames[i]+'"] img');
    await image.evaluate(img=>img.decode());
    assert.ok(await image.evaluate(img=>img.naturalWidth>=1920));
    assert.ok(Math.abs((await hero.boundingBox()).height-initialHeight)<2,'stable stage height');
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await hero.getByRole('button',{name:/عنوان بعدی|Next title|अगली फ़िल्म/}).click();
  }
  assert.equal(ids.size,total,'each slide is a different title');
  assert.equal(await page.locator('#classics [data-classic-film]').count(),8);
  assert.equal(await page.locator('#classics a[href="/classics"]').count(),1);
  assert.equal(await page.locator('#classics a[href="/browse?section=old-iranian-films"]').count(),1);
  await page.close();
 }}finally{await browser.close();}
});

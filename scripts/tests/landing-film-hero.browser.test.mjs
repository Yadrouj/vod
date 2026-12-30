import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const origin=process.env.APPS_TEST_ORIGIN;
test('each landing language opens with its own feature and keeps the other picks on mobile and desktop',{
 skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:180000,
},async()=>{
 assert.ok(['127.0.0.1','localhost'].includes(new URL(origin).hostname));
 const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
 const browser=await chromium.launch({channel:'chrome'});
 try{for(const [width,locale] of [[320,'fa'],[390,'hi'],[390,'en'],[1440,'en'],[1440,'fa']]){
  const page=await browser.newPage({viewport:{width,height:900},isMobile:width<600,hasTouch:width<600,serviceWorkers:'block',reducedMotion:'reduce'});
  await page.context().addCookies([{name:'vod_locale',value:locale,url:origin}]);
  const requested=new Set();
  await page.route('**/*',route=>{
   const request=route.request(),url=new URL(request.url());
   if(request.resourceType()==='media'||url.origin!==origin||url.pathname==='/api/analytics')return route.abort();
   if(request.resourceType()==='image'&&!url.pathname.startsWith('/media/hero/'))return route.abort();
   if(request.resourceType()==='image'&&!url.pathname.endsWith('-poster.jpg'))requested.add(url.pathname);
   return route.continue();
  });
  const response=await page.goto(origin,{waitUntil:'domcontentloaded',timeout:120000});
  assert.equal(response.status(),200);
  const hero=page.locator('[data-cinema-hero]:visible');await hero.waitFor({timeout:120000});
  // The server-rendered controls can be visible before the carousel is interactive.
  await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-cinema-hero] button'))
    .some(button => Object.keys(button).some(key => key.startsWith('__reactProps'))));
  // Stop automatic rotation so title/metadata assertions are deterministic.
  await hero.getByRole('button',{name:/چرخش خودکار|Automatic rotation|फ़िल्में अपने आप बदलें/}).click();
  const total=Number(await hero.getAttribute('data-featured-count'));
  assert.equal(total,8);
  assert.ok(requested.size<=2,'only the first two full hero images may load on entry');
  const ids=new Set(),images=new Set();
  const links={world:'/watch/tt33764258',sunrise:'/watch/tt32558705',premiere:'/tt13918446#downloads',india:'/watch/tt23849204',classics:'/watch/old-iranian-1348046'};
  const featureNames=locale==='hi'?['india','sunrise','premiere','classics']:locale==='en'?['world','sunrise','premiere','india','classics']:['sunrise','premiere','india','classics'];
  const expected=featureNames.map(name=>links[name]);
  assert.equal(await page.locator('main[data-home-locale]').getAttribute('data-home-locale'),locale);
  assert.equal(await page.locator('[data-section="world-cinema"]').count(),locale==='en'?1:0);
  assert.equal(await page.locator('.film-landing-content #indian-music').count(),1);
  if (locale==='hi') {
   assert.equal(await page.locator('.film-landing-content > :first-child').getAttribute('id'),'india');
   assert.equal(await page.locator('#india + #indian-music').count(),1);
   assert.equal(await hero.locator('h2').innerText(),'12वीं फ़ेल');
  }
  const initialHeight=(await hero.boundingBox()).height;
  for(let i=0;i<total;i++){
   const play=hero.locator('[data-hero-actions] a').first();
   const href=await play.getAttribute('href');
   if(i<expected.length) assert.equal(href,expected[i]);
   else assert.match(href,/^\/watch\//);
   ids.add(href);
   assert.ok((await hero.locator('h2').textContent()).trim());
   assert.equal(await hero.locator('a[href*="imdb.com/chart/top/"] time').count(),i<expected.length?0:1);
   const current=await hero.getAttribute('data-featured-title');
   const image=hero.locator('[data-hero-slide="'+current+'"] img');
   await image.evaluate(img=>img.decode());
   images.add(await image.evaluate(img=>img.currentSrc));
   assert.ok(await image.evaluate(img=>img.naturalWidth>=1920));
   assert.ok(await hero.locator('[data-hero-slide] img').count()<=2);
   assert.ok(Math.abs((await hero.boundingBox()).height-initialHeight)<2,'stable stage height for '+current+' at '+width);
   assert.ok(await hero.locator('button[aria-current=true]').evaluate(el=>{
     const box=el.getBoundingClientRect();return box.left>=0&&box.right<=innerWidth;
   }));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await hero.getByRole('button',{name:/عنوان بعدی|Next title|अगली फ़िल्म/}).click();
   await page.locator('[data-cinema-hero][data-featured-title="'+current+'"]:visible').waitFor({state:'hidden'});
  }
  assert.equal(ids.size,total,'each slide is a different title');
  assert.equal(images.size,total,'each slide uses its own landscape');
  assert.equal(await page.locator('#classics [data-classic-film]').count(),8);
  assert.equal(await page.locator('#classics a[href="/classics"]').count(),1);
  assert.equal(await page.locator('#classics a[href="/browse?section=old-iranian-films"]').count(),1);
  if (width===1440 && locale==='fa') {
   // Change while viewing a different slide. The new language must open with its first pick.
   await hero.getByRole('button',{name:'عنوان بعدی'}).click();
   const accents = new Set();
   for (const [next,first] of [['hi','tt23849204'],['en','tt33764258'],['fa','tt32558705']]) {
    await page.locator('.language-toggle select:visible').first().selectOption(next);
    await page.locator('main[data-home-locale="'+next+'"] [data-featured-title="'+first+'"]:visible').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'),next);
    assert.equal(await page.locator('[data-section="world-cinema"]').count(),next==='en'?1:0);
    assert.equal(await page.locator('#india + #indian-music').count(),next==='hi'?1:0);
    accents.add(await page.locator('main[data-home-locale]').evaluate(el=>getComputedStyle(el).getPropertyValue('--cinema-accent')));
   }
   assert.equal(accents.size,3);
  }
  await page.close();
 }}finally{await browser.close();}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
const origin=process.env.APPS_TEST_ORIGIN;
test('mobile search opens a full surface before typing and stays usable with keyboard, clear and content filters',{skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:180000},async()=>{
  assert.ok(['localhost','127.0.0.1'].includes(new URL(origin).hostname));
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),browser=await chromium.launch({channel:'chrome'});
  const results=Array.from({length:16},(_,i)=>({title:i?'House '+i:'House',imdbCode:'tt0412142'+i,type:'series',year:2026,posterUrl:null,imdbRating:8.7}));
  await mkdir('.media-cache/mobile-search-check',{recursive:true});
  try{for(const [width,height] of [[320,844],[390,844],[720,844],[844,390]])for(const entry of ['header','browse','music']){
    const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:'block'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));let lookups=0;
    await page.route('**/*',r=>r.request().resourceType()==='image'||new URL(r.request().url()).origin!==origin?r.abort():r.continue());
    await page.route('**/api/suggest?**',r=>{lookups++;return r.fulfill({json:{items:results}});});
    await page.route('**/api/music/search?**',r=>{lookups++;return r.fulfill({json:{items:results.map(t=>({...t,imdbCode:'music-'+t.imdbCode,type:'Track'})),artists:[]}});});
    await page.goto(origin+(entry==='header'?'/':entry==='browse'?'/browse?year=2026':'/music'),{waitUntil:'domcontentloaded'});
    if(entry==='header')await page.locator('button[aria-haspopup="dialog"][aria-label="جستجو"]:visible').first().click();
    else await page.locator('input.search').first().click();
    const dialog=page.locator('dialog[open]');await dialog.waitFor();
    let box=await dialog.boundingBox();assert.ok(box.width>=width-1&&box.height>=height-1,entry+' must open fully before entering a query');
    await dialog.locator('[data-search-start]').waitFor();assert.equal(lookups,0,'empty focus does not query the catalogue');
    const input=dialog.locator('input.search');await input.fill('h');assert.equal(await dialog.count(),1,'one character must not collapse the surface');
    await input.fill('house');await dialog.locator('[role="option"]').first().waitFor();
    await dialog.locator('header h2').click();assert.ok(await dialog.locator('[role="option"]').count()>0,'tapping the search header does not hide the results');
    const list=dialog.locator('[role="listbox"]');assert.ok((await list.boundingBox()).height>Math.min(300,height*.3));
    // Emulate the visual viewport left above a phone keyboard, without claiming
    // this desktop harness reproduces a native iOS keyboard.
    await page.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>350});visualViewport.dispatchEvent(new Event('resize'));});
    await page.waitForFunction(()=>Math.abs(document.querySelector('dialog[open]').getBoundingClientRect().height-350)<2);
    assert.ok((await list.boundingBox()).height>=64,'at least one complete match remains above the keyboard');
    const row=await dialog.locator('[role="option"]').first().boundingBox();assert.ok(row.y+row.height<=350,'the first result is not hidden behind the keyboard');
    const footer=await dialog.locator('.suggest-view-all').boundingBox();assert.ok(footer.y+footer.height<=350);
    await page.screenshot({path:'.media-cache/mobile-search-check/'+entry+'-'+width+'-keyboard.png'});
    await page.evaluate(()=>{delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'));});
    await dialog.getByRole('button',{name:/^پاک کردن$|^Clear$/}).click();
    await dialog.locator('[data-search-start]').waitFor();assert.equal(await input.inputValue(),'');
    assert.ok((await dialog.boundingBox()).height>=height-1,'clear keeps search fully open');
    await page.screenshot({path:'.media-cache/mobile-search-check/'+entry+'-'+width+'.png'});
    if(entry==='browse'){
      await input.fill('house');await dialog.getByRole('button',{name:'سریال',exact:true}).click();
      await input.press('Enter');await page.waitForURL(u=>u.pathname==='/browse'&&u.searchParams.get('q')==='house');
      assert.equal(new URL(page.url()).searchParams.get('year'),'2026');assert.deepEqual(new URL(page.url()).searchParams.getAll('type'),['series']);
    }else{
      await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
      assert.ok(await page.evaluate(()=>getComputedStyle(document.documentElement).overflow!=='hidden'&&getComputedStyle(document.body).overflow!=='hidden'),'closing restores page scroll');
    }
    assert.deepEqual(errors,[]);console.log(JSON.stringify({width,entry,fullscreen:true,keyboard:true,clear:true}));await page.close();
  }}finally{await browser.close();}
});

test('desktop inline search keeps its anchored suggestions instead of opening a phone dialog',{skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:60000},async()=>{
  assert.ok(['localhost','127.0.0.1'].includes(new URL(origin).hostname));
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),browser=await chromium.launch({channel:'chrome'});
  try{const p=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'});
    await p.route('**/*',r=>r.request().resourceType()==='image'||new URL(r.request().url()).origin!==origin?r.abort():r.continue());
    await p.route('**/api/music/search?**',r=>r.fulfill({json:{items:[{title:'ABBA',imdbCode:'track-fixture',type:'Track',year:2026,posterUrl:null,imdbRating:null}],artists:[]}}));
    await p.goto(origin+'/music',{waitUntil:'domcontentloaded'});await p.locator('input.search').first().click();await p.locator('input.search').first().fill('abba');
    await p.locator('[role="option"]').first().waitFor();assert.equal(await p.locator('dialog[open]').count(),0);
  }finally{await browser.close();}
});

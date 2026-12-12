import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const origin=process.env.APPS_TEST_ORIGIN;
test('search history repeats, removes and clears explicit searches on mobile and desktop',
 {skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:180000},async()=>{
 const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),browser=await chromium.launch({channel:'chrome'});
 try{for(const width of [393,1280]){
   const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:'block'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>r.request().resourceType()==='image'||new URL(r.request().url()).origin!==origin?r.abort():r.continue());
   await page.route('**/api/suggest?**',r=>r.fulfill({json:{items:[{title:'House',imdbCode:'tt0412142',type:'series',year:2004,posterUrl:null,imdbRating:8.7}]}}));
   await page.route('**/api/music/search?**',r=>r.fulfill({json:{items:[]}}));
   await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
   await page.evaluate(()=>localStorage.setItem('sarvnema:search-history:v1',JSON.stringify(['Breaking Bad','ABBA'])));
   const open=async()=>{
     await page.locator('button[aria-haspopup="dialog"][aria-label="جستجو"]:visible').first().click();
     const panel=page.locator('dialog[open]');await panel.waitFor();return panel;
   };
   let panel=await open(),history=panel.locator('[data-search-history]');await history.waitFor();
   await history.getByRole('button',{name:'حذف ABBA از سابقه',exact:true}).click();
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('sarvnema:search-history:v1'))),['Breaking Bad']);
   await history.getByRole('button',{name:'Breaking Bad',exact:true}).click();
   assert.equal(await panel.locator('input.search').inputValue(),'Breaking Bad');
   await panel.locator('input.search').fill('house');await panel.locator('[role=option]').first().waitFor();
   await panel.locator('[role=option]').first().click();await page.waitForURL('**/tt0412142');
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('sarvnema:search-history:v1'))),['house','Breaking Bad']);
   await page.goto(origin+'/',{waitUntil:'domcontentloaded'});panel=await open();history=panel.locator('[data-search-history]');
   assert.equal(await history.locator('li').count(),2);
   const box=await history.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width+1);
   await history.getByRole('button',{name:'پاک کردن همه',exact:true}).click();
   assert.equal(await history.count(),0);assert.equal(await page.evaluate(()=>localStorage.getItem('sarvnema:search-history:v1')),null);
   assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close();}
});

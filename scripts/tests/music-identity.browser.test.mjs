import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const origin=process.env.APPS_TEST_ORIGIN;
test('Persian/English artist searches resolve the same profile on mobile, desktop and the All tab',
  {skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:240000},async t=>{
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge'});
  t.after(()=>browser.close());
  const cases=[['حبیب','Habib','حبیب'],['گوگوش','Googoosh','googoosh'],['هایده','Hayedeh','hayedeh']];
  for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:844},serviceWorkers:'block'});
    page.setDefaultTimeout(45000);
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200));});
    await page.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      return url.origin===origin&&!['media','image'].includes(req.resourceType()) ? route.continue():route.abort();
    });
    await page.goto(origin+'/music',{waitUntil:'domcontentloaded',timeout:90000});
    await page.waitForTimeout(1800);
    await page.locator('input[role=combobox]').first().click();
    const input=page.locator('input[role=combobox]:visible').last();
    for(const [persian,english,slug] of cases)for(const query of [persian,english]){
      await input.fill(query);
      const first=page.locator('.suggest-item[role=option]').first();
      await page.waitForFunction(({slug})=>{
        const first=document.querySelector('.suggest-item[role=option]');
        return first?.getAttribute('href')==='/music/artists/'+encodeURIComponent(slug);
      },{slug});
      assert.equal(await first.locator('strong').innerText(),persian);
      assert.equal(await page.locator('.suggest-item[href^="/music/artists/"]').count(),1);
    }
    await input.fill('حبیب');
    await page.locator('.suggest-item[href="/music/artists/%D8%AD%D8%A8%DB%8C%D8%A8"]').click();
    await page.locator('h1').filter({hasText:'حبیب'}).waitFor();
    assert.equal(new URL(page.url()).pathname,'/music/artists/%D8%AD%D8%A8%DB%8C%D8%A8');
    await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:90000});
    await page.waitForTimeout(1800);
    const trigger=page.locator('button[aria-label="جستجو"]:visible').first();
    const field=page.locator('[data-discovery-search] input[role=combobox]');
    for(let retry=0;retry<3&&!await field.isVisible();retry++){
      await trigger.click();
      try{await field.waitFor({state:'visible',timeout:5000});}catch{}
    }
    await field.fill('حبیب');
    await page.waitForFunction(()=>document.querySelector('[data-discovery-search] .suggest-item')?.getAttribute('href')==='/music/artists/%D8%AD%D8%A8%DB%8C%D8%A8');
    await field.press('Enter');
    await page.waitForURL('**/music/artists/%D8%AD%D8%A8%DB%8C%D8%A8');
    await page.locator('h1').filter({hasText:'حبیب'}).waitFor();
    assert.deepEqual(errors,[]);
    await page.close();
  }
});

test('typing in the server-rendered music field survives delayed client hydration',
  {skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:120000},async t=>{
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge'});
  t.after(()=>browser.close());
  for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:844},serviceWorkers:'block'});
  let ready=false,release;
  const gate=new Promise(resolve=>{release=resolve;});
  t.after(()=>release());
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==origin||['image','media'].includes(req.resourceType()))return route.abort();
    if(req.resourceType()==='script'&&!ready)await gate;
    return route.continue();
  });
  await page.goto(origin+'/music',{waitUntil:'commit',timeout:60000});
  await page.locator('input[role=combobox]').first().fill('حبیب');
  ready=true;release();
  await page.waitForFunction(()=>document.querySelector('.suggest-item[role=option]')?.getAttribute('href')==='/music/artists/%D8%AD%D8%A8%DB%8C%D8%A8',null,{timeout:40000});
  assert.equal(await page.locator('input[role=combobox]:visible').last().inputValue(),'حبیب');
  await page.close();
  }
});

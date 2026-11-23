import test from "node:test";
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {mkdir} from 'node:fs/promises';
const origin=process.env.APPS_TEST_ORIGIN;
test("source picker on phones and desktop: choose episode, edition, quality and publisher without switching on cancel",{skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:150000},async()=>{
  assert.ok(["localhost","127.0.0.1"].includes(new URL(origin).hostname));
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser=await chromium.launch({channel:"chrome"});
  try{for(const width of [320,390,1280]){
    const page=await browser.newPage({viewport:{width,height:850},hasTouch:width<760,isMobile:width<760,serviceWorkers:"block"});
    // Exercise real media failure recovery on the phone, normal settings on desktop.
    const wav=Buffer.alloc(44+16000);
    wav.write("RIFF");wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);
    wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);
    wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(wav.length-44,40);
    await page.route("**/*",r=>r.request().resourceType()==="media"?(width<760?r.abort():r.fulfill({contentType:"audio/wav",body:wav})):new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.goto(origin+"/watch/tt0903747?season=1&episode=1",{waitUntil:"domcontentloaded"});
    if(width<760)await page.locator("[data-player-recovery]").getByRole("button",{name:/انتخاب منبع|Choose source/}).click();
    else {
      await page.waitForFunction(()=>document.querySelector("video.player")?.readyState>=2);
      await page.locator("[data-settings-trigger]:visible").first().click();
      await page.getByRole("button",{name:/کیفیت و منبع|Quality & source/}).first().click();
    }
    const picker=page.locator("[data-player-editions]:visible");
    await picker.waitFor();assert.equal(await picker.locator("fieldset").count(),3);
    const before=await page.locator("video").first().getAttribute("src");
    const kinds=picker.locator('[data-edition-types] button');assert.ok(await kinds.count()>0);
    if(await kinds.count()>1)await kinds.nth(1).click();
    const qualities=await picker.locator('[data-edition-qualities] button').allTextContents();
    const nums=qualities.map(s=>parseInt(s)).filter(Number.isFinite);assert.deepEqual(nums,[...nums].sort((a,b)=>b-a));
    const publishers=picker.locator('a[target="_blank"]');
    for(const url of await publishers.evaluateAll(ns=>ns.map(n=>n.href)))assert.doesNotMatch(url,/\.(mkv|mp4)(\?|$)|[?]expires=|\.cdn\.ir/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await picker.locator('[data-edition-types]').getByRole('button',{name:/^دوبله فارسی$|^Persian dubbed$/}).click();
    assert.ok(await picker.locator('a[target="_blank"]').count()>0,'the known publisher has a real page link');
    await mkdir('.media-cache/player-picker-check',{recursive:true});
    await page.screenshot({path:'.media-cache/player-picker-check/picker-'+width+'.png'});
    await page.keyboard.press("Escape");await picker.waitFor({state:"hidden"});
    assert.equal(await page.locator("video").first().getAttribute("src"),before);
    await page.close();
  }}finally{await browser.close();}
});

test('a failed first source recovers without a reload, keeps the same episode, and stops after bounded failures',{skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:90000},async()=>{
  assert.ok(['localhost','127.0.0.1'].includes(new URL(origin).hostname));
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),browser=await chromium.launch({channel:'chrome'});
  try{
    const wav=Buffer.alloc(44+16000*60);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
    const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),requests=[];
    let badFile='',failAll=false,documents=0;
    await page.route('**/*',r=>{
      const url=new URL(r.request().url());if(r.request().isNavigationRequest())documents++;
      if(r.request().resourceType()==='media'){
        requests.push(url.href);const file=url.pathname.split('/').at(-1);badFile||=file;
        return failAll||file===badFile?r.abort():r.fulfill({contentType:'audio/wav',body:wav});
      }
      return url.origin===origin?r.continue():r.abort();
    });
    await page.goto(origin+'/watch/tt0903747?season=1&episode=1',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('video.player')?.readyState>=2);
    assert.ok(requests.length>=2);assert.ok(requests.every(u=>!u.includes('2645266-0-')));
    const source=await page.locator('video').first().getAttribute('src');assert.match(source,/S01E01/i);assert.doesNotMatch(source,/HardSub|Farsi\.Sub|SoftSub/);
    await page.locator('[data-player-center]:visible').click();await page.waitForFunction(()=>document.querySelector('video')?.currentTime>0);
    assert.equal(documents,1,'no document reload is required to recover');
    failAll=true;await page.evaluate(()=>{const video=document.querySelector('video');video.src=video.src;video.load()});
    await page.locator('[data-player-recovery]').waitFor();const total=requests.length;
    await page.waitForTimeout(500);assert.equal(requests.length,total,'a finite recovery budget prevents a retry loop');
  }finally{await browser.close();}
});

test("a second navigation wins while a first one is pending; returning to a query reuses its suggestions",{skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:90000},async()=>{
  assert.ok(["localhost","127.0.0.1"].includes(new URL(origin).hostname));
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser=await chromium.launch({channel:"chrome"});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:"block"});
    let lookups=0;
    await page.route("**/*",async r=>{
      const u=new URL(r.request().url());
      if(u.origin!==origin)return r.abort();
      if(u.pathname==="/api/music/search"&&u.searchParams.get("q")==="abba")lookups++;
      return r.continue();
    });
    await page.goto(origin+"/music",{waitUntil:"domcontentloaded"});
    await page.locator('input.search').first().click();
    const input=page.locator('dialog[open] input.search');
    await input.fill("abba");await page.locator('[role="listbox"] [role="option"]').first().waitFor();
    await input.press("Escape");await page.locator('input.search').first().click();await input.fill("");await input.fill("abba");
    await page.locator('[role="listbox"] [role="option"]').first().waitFor();
    // Allow the debounce interval to pass; no second network request is needed.
    await page.waitForTimeout(300);assert.equal(lookups,1);
    await input.press("Escape");
    const cards=page.locator("a.music-card");
    const hrefs=await cards.evaluateAll(nodes=>[...new Set(nodes.map(n=>n.getAttribute("href")))].slice(0,2));
    assert.equal(hrefs.length,2);
    await page.route(origin+hrefs[0]+"*",async r=>{await new Promise(ok=>setTimeout(ok,700));await r.continue().catch(()=>{});});
    await page.evaluate(([a,b])=>{
      const find=s=>Array.from(document.querySelectorAll("a.music-card")).find(n=>n.getAttribute("href")===s);
      find(a).click();find(b).click();
    },hrefs);
    await page.waitForURL(origin+hrefs[1]);await page.waitForFunction(()=>!document.documentElement.classList.contains("is-route-pending"));
    assert.equal(new URL(page.url()).pathname,hrefs[1]);
  }finally{await browser.close();}
});

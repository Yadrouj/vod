import test from "node:test";
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const origin=process.env.APPS_TEST_ORIGIN;
test("source picker on phones and desktop: choose episode, edition, quality and publisher without switching on cancel",{skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:150000},async()=>{
  assert.ok(["localhost","127.0.0.1"].includes(new URL(origin).hostname));
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser=await chromium.launch({channel:"chrome"});
  try{for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:850},hasTouch:width===390,isMobile:width===390,serviceWorkers:"block"});
    // Exercise real media failure recovery on the phone, normal settings on desktop.
    const wav=Buffer.alloc(44+16000);
    wav.write("RIFF");wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);
    wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);
    wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(wav.length-44,40);
    await page.route("**/*",r=>r.request().resourceType()==="media"?(width===390?r.abort():r.fulfill({contentType:"audio/wav",body:wav})):new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.goto(origin+"/watch/tt0903747?season=1&episode=1",{waitUntil:"domcontentloaded"});
    if(width===390)await page.locator("[data-player-recovery]").getByRole("button",{name:/انتخاب منبع|Choose source/}).click();
    else {
      await page.waitForFunction(()=>document.querySelector("video.player")?.readyState>=2);
      await page.locator("[data-settings-trigger]:visible").first().click();
      await page.getByRole("button",{name:/کیفیت و منبع|Quality & source/}).first().click();
    }
    const picker=page.locator("[data-player-editions]:visible");
    await picker.waitFor();const selects=picker.locator("select");assert.equal(await selects.count(),3);
    const before=await page.locator("video").first().getAttribute("src");
    const kinds=await selects.nth(0).locator("option").allTextContents();assert.ok(kinds.length>0);
    if(kinds.length>1)await selects.nth(0).selectOption({index:1});
    const qualities=await selects.nth(1).locator("option").allTextContents();
    const nums=qualities.map(s=>parseInt(s)).filter(Number.isFinite);assert.deepEqual(nums,[...nums].sort((a,b)=>b-a));
    assert.doesNotMatch(await selects.nth(2).innerText(),/https?:\/\/|\.mkv|[?]expires=/i);
    await page.keyboard.press("Escape");await picker.waitFor({state:"hidden"});
    assert.equal(await page.locator("video").first().getAttribute("src"),before);
    await page.close();
  }}finally{await browser.close();}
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
    const input=page.locator("input.search").first();
    await input.fill("abba");await page.locator('[role="listbox"] [role="option"]').first().waitFor();
    await input.press("Escape");await input.fill("");await input.fill("abba");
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

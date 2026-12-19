import test from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const origin = process.env.APPS_TEST_ORIGIN;
test("Yalda appearance, dismissible community links, playlist and documentary links",
  {skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:180_000}, async t => {
  const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||"msedge"});
  t.after(()=>browser.close());
  for (const width of [390,1280]) {
    const page = await browser.newPage({viewport:{width,height:900},serviceWorkers:"block"});
    await page.route("**/*",route=>new URL(route.request().url()).origin===origin ? route.continue() : route.abort());
    await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
    assert.equal(await page.locator("html").getAttribute("data-season"),"yalda");
    assert.equal(await page.locator("[data-yalda-banner]").count(),0);
    const footer=page.locator("[data-community-footer]");
    const dialog=page.locator("dialog.community-dialog[open]");
    if (!await dialog.isVisible()) await footer.getByRole("button",{name:/راهنمای دسترسی|Access information/}).click();
    assert.equal(await dialog.getByRole("link",{name:/تلگرام|Telegram/}).getAttribute("href"),"https://t.me/sarvnema");
    assert.equal(await dialog.getByRole("link",{name:/اینستاگرام|Instagram/}).getAttribute("href"),"https://www.instagram.com/sarvnemair/");
    assert.equal(await dialog.getByRole("link",{name:/نشانی جایگزین|Alternate address/}).getAttribute("href"),"https://sarvnema.zambeel.ir");
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    assert.ok(await footer.getByRole("link",{name:/تلگرام|Telegram/}).isVisible());
    assert.equal(await page.locator("a[href='https://t.me/sarvnema']").count(),1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
    await page.locator("main .yalda-playlist-link").click();
    await page.locator(".collection-intro h1").waitFor();
    assert.ok(await page.getByRole("button",{name:/^پخش /}).count() >= 50);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
    await page.goto(origin+"/documentaries",{waitUntil:"domcontentloaded"});
    await page.locator("[data-documentary-page] h1").waitFor();
    assert.ok(await page.locator("a[href='/browse?genre=Documentary']").count());
    for (const host of ["hexdl.com","filmekade.ir","topfilme.ir"]) {
      assert.ok(await page.locator("a[href^='https://"+host+"/genre-movies/']").count(),host);
    }
    assert.ok(await page.locator("a[href^='https://filmekade.ir/']:not([href*='/genre-movies/'])").count());
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
    await page.goto(origin+"/music",{waitUntil:"domcontentloaded"});
    await page.locator("[data-yalda-music-feature]").waitFor();
    assert.ok(await page.locator("header .brand-logo [data-yalda-brand-trim]").first().isVisible());
    const stickers=page.locator(".music-card-cover [data-yalda-ornament]");
    assert.ok(await stickers.count()>0);
    assert.equal(await stickers.first().evaluate(e=>getComputedStyle(e).pointerEvents),'none');
    assert.ok((await stickers.evaluateAll(nodes=>new Set(nodes.map(n=>n.dataset.yaldaOrnament)).size))>=2);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
    await page.close();
  }
});

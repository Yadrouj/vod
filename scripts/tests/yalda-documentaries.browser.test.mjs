import test from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const origin = process.env.APPS_TEST_ORIGIN;
test("Yalda homepage and documentary source links work on mobile and desktop",
  {skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:180_000}, async t => {
  const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||"msedge"});
  t.after(()=>browser.close());
  for (const width of [390,1280]) {
    const page = await browser.newPage({viewport:{width,height:900},serviceWorkers:"block"});
    await page.route("**/*",route=>new URL(route.request().url()).origin===origin ? route.continue() : route.abort());
    await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
    const banner=page.locator("[data-yalda-banner]");
    assert.equal(await banner.getByRole("link",{name:/تلگرام|Telegram/}).getAttribute("href"),"https://t.me/sarvnema");
    assert.equal(await banner.getByRole("link",{name:/اینستاگرام|Instagram/}).getAttribute("href"),"https://www.instagram.com/sarvnemair/");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
    await banner.getByRole("link",{name:/مستند|Documentaries/}).click();
    await page.locator("[data-documentary-page] h1").waitFor();
    assert.ok(await page.locator("a[href='/browse?genre=Documentary']").count());
    for (const host of ["hexdl.com","filmekade.ir","topfilme.ir"]) {
      assert.ok(await page.locator("a[href^='https://"+host+"/genre-movies/']").count(),host);
    }
    assert.ok(await page.locator("a[href='https://filmekade.ir/the-rescue-2021/']").count());
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
    await page.close();
  }
});

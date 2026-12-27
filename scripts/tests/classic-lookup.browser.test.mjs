import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

const origin = process.env.APPS_TEST_ORIGIN;
const playwright = process.env.PLAYWRIGHT_MODULE;
test("the selected classic upload survives lookup and Telegram controls wait for hydration", {
  skip: !origin || !playwright, timeout: 180000,
}, async t => {
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname));
  const { chromium } = await import(pathToFileURL(playwright).href);
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: {width:390,height:844}, serviceWorkers: "block" });
  page.setDefaultTimeout(60000);
  let release;
  const loading = new Promise(resolve => { release = resolve; });
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin || ["media","image"].includes(req.resourceType())) return route.abort();
    if (url.pathname === "/api/torrents/telegram" && req.method() === "GET") {
      return route.fulfill({ json: { botUsername: "Sarvnema_bot", partBytes: 50000000, maxBytes: 1500000000 } });
    }
    if (url.pathname.startsWith("/api/")) return route.abort();
    if (req.resourceType() === "script") await loading;
    return route.continue();
  });
  await page.goto(origin + "/torrents", { waitUntil:"commit" });
  const telegram = page.locator("[data-torrent-telegram]").first();
  const fallback = page.locator('nav a[href="https://t.me/Sarvnema_bot"]');
  try {
    await telegram.waitFor();
    assert.ok(await telegram.isDisabled());
    await fallback.waitFor({timeout:12000});
  } finally { release(); }
  await fallback.waitFor({state:"detached"});
  await telegram.click();
  await page.locator('[role="dialog"]:visible,dialog:visible').first().waitFor();

  const selected = "iK_yr_i3LUQ";
  await page.goto(origin + "/classics?video=" + selected + "#lookup", { waitUntil:"domcontentloaded" });
  const target = "/watch/old-iranian-1357016?player=youtube&video=" + selected;
  await page.locator('#lookup a[href="' + target + '"]').click();
  await page.waitForURL(origin + target);
  await page.locator(".youtube-player-poster").click();
  const src = await page.locator("#youtube-player iframe").getAttribute("src");
  assert.equal(new URL(src).pathname, "/embed/" + selected);
});

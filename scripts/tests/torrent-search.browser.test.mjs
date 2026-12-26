import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

const origin = process.env.APPS_TEST_ORIGIN;
const id = "Sample_Collection-2";
// Inert dictionary with no pieces, tracker, web seed or media.
const fixture = Buffer.from("d4:infod4:name12:fixture-onlyee");
const item = {
  id, title: "Sample Collection", type: "texts", year: 2020, size: fixture.length,
  license: "CC0 1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  sourceUrl: "https://archive.org/details/" + id,
  downloadUrl: `https://archive.org/download/${id}/${id}_archive.torrent`,
};

test("mobile torrent search saves an item across reload, opens its exact link and downloads a metadata attachment", {
  skip: !origin || !process.env.PLAYWRIGHT_MODULE, timeout: 120000,
}, async t => {
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname));
  const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    serviceWorkers: "block", acceptDownloads: true,
  });
  const errors = [], calls = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: async data => { window.sharedItem = data.url; } });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: { writeText: async text => { window.sharedItem = text; } },
    });
  });
  await page.context().route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || ["image", "media"].includes(request.resourceType())) return route.abort();
    if (!url.pathname.startsWith("/api/torrents")) return route.continue();
    calls.push(url);
    if (request.method() !== "GET") return route.fulfill({ status: 405 });
    if (url.pathname === "/api/torrents") {
      const valid = url.searchParams.get("item") === id || url.searchParams.get("q")?.toLowerCase() === "sample";
      return route.fulfill({ json: { items: valid ? [item] : [] } });
    }
    if (url.pathname === "/api/torrents/download" && url.search === "?item=" + id) {
      return route.fulfill({ contentType: "application/x-bittorrent", body: fixture,
        headers: { "content-disposition": `attachment; filename="${id}_archive.torrent"` } });
    }
    return route.fulfill({ status: 404 });
  });

  await page.goto(origin + "/torrents", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(()=>Object.keys(document.querySelector('input[name=q]')||{}).some(key=>key.startsWith('__reactProps')));
  await page.locator("input[name=q]:visible").fill("sample");
  await page.locator("[data-torrent-submit]:visible").tap();
  await page.waitForURL(/q=sample/);
  const result = page.locator("[data-torrent-result]").filter({ hasText: item.title });
  await result.waitFor();
  assert.ok(calls.some(url => url.searchParams.get("q") === "sample" && url.searchParams.has("type")));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await result.locator("[data-torrent-save]").tap();
  await page.waitForFunction(key => Object.values(localStorage).some(value => value.includes(key)), id);
  await page.reload({ waitUntil: "domcontentloaded", timeout:60000 });
  await page.waitForFunction(()=>Object.keys(document.querySelector('input[name=q]')||{}).some(key=>key.startsWith('__reactProps')));
  await page.locator("[data-torrent-saved]:visible").tap();
  const saved = page.locator("[data-saved-item]").filter({ hasText: item.title });
  await saved.waitFor();
  const link = origin + "/torrents?item=" + id;
  assert.equal(await saved.evaluate(anchor => anchor.href), link);
  const lookup = page.waitForRequest(request => request.url() === origin + "/api/torrents?item=" + id);
  await saved.tap();
  await lookup;
  await page.waitForURL(link);
  await result.locator("[data-torrent-share]").tap();
  await page.waitForFunction(() => Boolean(window.sharedItem));
  assert.equal(await page.evaluate(() => window.sharedItem), link);
  const pending = page.waitForEvent("download");
  await result.locator("[data-torrent-download]").tap();
  const download = await pending;
  assert.match(download.suggestedFilename(), /\.torrent$/);
  assert.match(download.url(), /^blob:/);
  assert.equal(await download.failure(), null);
  assert.ok(calls.some(url => url.href === origin + "/api/torrents/download?item=" + id));
  assert.deepEqual(errors, []);
});

test("EXT.to renders in SarvNema and supports local import, save and exact sharing without opening a tab", {
  skip: !origin || !process.env.PLAYWRIGHT_MODULE, timeout: 120000,
}, async t => {
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname));
  const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block",
  });
  const context = page.context(), errors = [], calls = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => Object.defineProperty(navigator, "share", {
    configurable: true, value: async data => { window.sharedItem = data.url; },
  }));
  await context.route("**/*", route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === "https://ext.to") {
      calls.push(url.href);
      return route.abort();
    }
    if (url.origin !== origin || ["image", "media"].includes(request.resourceType())) return route.abort();
    if (url.pathname === "/api/torrents/ext") {
      calls.push(url.href);
      const target = "https://ext.to/debian-netinst-123456/";
      return route.fulfill({ json: { source: "index", items: [
        {id: "link:" + target, kind: "ext", title: "debian netinst", url: target, source: "ext.to"},
      ] } });
    }
    if (url.pathname === "/api/torrents") {
      calls.push(url.href);
      return route.fulfill({ json: {items: [item]} });
    }
    if (url.pathname === "/api/torrents/ext-file") {
      calls.push(url.href);
      return route.fulfill({json: {status:"available",url:"https://ext.to/files/debian-netinst-123456.torrent"}});
    }
    if (url.pathname.startsWith("/api/torrents")) { calls.push(url.href); return route.abort(); }
    return route.continue();
  });
  await page.goto(origin + "/torrents", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(()=>Object.keys(document.querySelector('input[name=q]')||{}).some(key=>key.startsWith('__reactProps')));
  await page.locator("input[name=q]:visible").fill("Debian netinst");
  await page.locator("[data-torrent-submit]:visible").tap();
  const listed = page.locator("[data-torrent-result]:visible").filter({ hasText: "debian netinst" });
  await listed.waitFor();
  assert.equal(context.pages().length, 1);
  assert.equal(new URL(page.url()).searchParams.get("q"), "Debian netinst");
  assert.equal(await page.locator("[data-ext-source]:visible").getAttribute("data-ext-source"), "index");
  assert.equal(await listed.locator("[data-torrent-open=ext]").getAttribute("href"), "https://ext.to/debian-netinst-123456/");
  await page.locator("[data-torrent-result]:visible").filter({hasText:item.title}).waitFor();
  assert.equal(await page.locator("[data-torrent-result]").first().getAttribute("data-source"), "ext");
  await page.locator('[data-provider="ext"]').tap();
  assert.equal(await page.locator('[data-torrent-result][data-source="publisher"]').count(), 0);
  await page.locator('[data-provider="publishers"]').tap();
  assert.equal(await listed.count(), 0);
  await page.locator('[data-provider="all"]').tap();
  await listed.waitFor();
  await listed.locator("[data-torrent-resolve]").tap();
  assert.equal(await listed.locator("[data-torrent-direct]").getAttribute("href"), "https://ext.to/files/debian-netinst-123456.torrent");
  await listed.locator("[data-torrent-save]").tap();
  await listed.locator("[data-torrent-share]").tap();
  await page.waitForFunction(() => Boolean(window.sharedItem));
  assert.equal(await page.evaluate(() => window.sharedItem), origin + "/torrents?view=ext#link=" + encodeURIComponent("https://ext.to/debian-netinst-123456/"));
  await page.evaluate(() => { window.sharedItem = ""; });
  await page.locator("details:has([data-ext-import]) summary:visible").tap();
  await page.locator("[data-ext-import]:visible").setInputFiles({
    name:"entries.html", mimeType:"text/html",
    buffer:Buffer.from('<script>throw Error("unexpected script")</script><a href="/linux-desktop-9876/">example</a>'),
  });
  await page.locator("[data-torrent-result]:visible").filter({hasText:"linux desktop"}).waitFor();
  assert.equal(await page.locator("[data-ext-source]:visible").getAttribute("data-ext-source"), "file");
  const magnet = "magnet:?xt=urn:btih:" + "23".repeat(20) + "&dn=Test%20ISO";
  const input = page.locator("input[name=link]:visible");
  await input.fill(magnet + "&tr=https://example.org/private");
  await page.locator("[data-ext-preview]:visible").tap();
  const result = page.locator("[data-torrent-result]:visible").filter({ hasText: "Test ISO" });
  await result.waitFor();
  assert.equal(await result.locator("[data-torrent-open=magnet]").getAttribute("href"), magnet);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await result.locator("[data-torrent-save]").tap();
  await result.locator("[data-torrent-share]").tap();
  await page.waitForFunction(() => Boolean(window.sharedItem));
  const link = origin + "/torrents?view=ext#link=" + encodeURIComponent(magnet);
  assert.equal(await page.evaluate(() => window.sharedItem), link);
  await page.reload({ waitUntil: "domcontentloaded", timeout:60000 });
  await result.waitFor();
  await page.locator("[data-torrent-saved]:visible").tap();
  const saved = page.locator("[data-saved-item]:visible").filter({ hasText: "Test ISO" });
  assert.equal(await saved.evaluate(a => a.href), link);
  await saved.tap();
  await page.waitForURL(link);
  await result.waitFor();
  const sample = "https://example.org/sample.torrent";
  await input.fill(sample);
  await page.locator("[data-ext-preview]:visible").tap();
  const file = page.locator("[data-torrent-open=file]:visible");
  await file.waitFor();
  assert.equal(await file.getAttribute("href"), sample);
  assert.ok(calls.length > 0);
  assert.ok(calls.every(url=>new URL(url).origin === origin));
  assert.ok(calls.some(url=>new URL(url).pathname === "/api/torrents"));
  assert.ok(calls.some(url=>new URL(url).pathname === "/api/torrents/ext-file"));
  assert.deepEqual(errors, []);
});

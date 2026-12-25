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

  await page.goto(origin + "/torrents", { waitUntil: "load", timeout: 60000 });
  await page.locator("input[name=q]:visible").fill("sample");
  await page.locator("[data-torrent-submit]:visible").tap();
  const result = page.locator("[data-torrent-result]").filter({ hasText: item.title });
  await result.waitFor();
  assert.ok(calls.some(url => url.searchParams.get("q") === "sample" && url.searchParams.has("type")));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await result.locator("[data-torrent-save]").tap();
  await page.waitForFunction(key => Object.values(localStorage).some(value => value.includes(key)), id);
  await page.reload({ waitUntil: "load" });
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

test("EXT.to opens a separate first-party search and previews, saves and shares links locally", {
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
    if (url.origin === "https://ext.to" && request.resourceType() === "document") {
      calls.push(url.href);
      return route.fulfill({ contentType: "text/plain", body: "Search opened" });
    }
    if (url.origin !== origin || ["image", "media"].includes(request.resourceType())) return route.abort();
    if (url.pathname.startsWith("/api/torrents")) { calls.push(url.href); return route.abort(); }
    return route.continue();
  });
  await page.goto(origin + "/torrents", { waitUntil: "load", timeout: 60000 });
  await page.locator("[data-torrent-ext]:visible").tap();
  // Both tabs have a q input. Wait for the EXT form after client navigation.
  await page.locator('form[action="https://ext.to/browse/"] input[name=q]:visible').fill("Debian netinst");
  const popup = context.waitForEvent("page");
  await page.locator("[data-ext-submit]:visible").tap();
  const search = await popup;
  await search.waitForURL("https://ext.to/browse/?q=Debian+netinst");
  await search.close();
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
  await page.reload({ waitUntil: "load" });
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
  assert.deepEqual(calls, ["https://ext.to/browse/?q=Debian+netinst"]);
  assert.deepEqual(errors, []);
});

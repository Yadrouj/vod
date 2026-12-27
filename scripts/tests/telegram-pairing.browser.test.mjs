import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

const origin = process.env.APPS_TEST_ORIGIN;
const playwright = process.env.PLAYWRIGHT_MODULE;

test("website code hands one selected file to a delayed Telegram Mini App and requires consent", {
  skip: !origin || !playwright, timeout: 180000,
}, async t => {
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname));
  const { chromium } = await import(pathToFileURL(playwright).href);
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  t.after(() => browser.close());
  const code = "ABCDE-23456", auth = "fake-signed-init-data";
  const files = [{ index: 1, name: "sample.pdf", size: 1234 }, { index: 2, name: "notes.pdf", size: 256 }];
  const calls = [], leaked = [];
  let resolveSdk;
  const delayed = new Promise(resolve => { resolveSdk = resolve; });
  async function open(path, language) {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 }, serviceWorkers: "block" });
    page.setDefaultTimeout(45000);
    await page.context().addCookies([{ name: "vod_locale", value: language, url: origin }]);
    await page.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      if ([code, code.replace("-", ""), auth, "web-ticket", "mini-ticket"].some(secret => url.href.includes(secret))) leaked.push(url.pathname);
      if (url.origin === "https://telegram.org" && url.pathname.endsWith("telegram-web-app.js")) {
        await delayed;
        return route.fulfill({ contentType: "application/javascript", body:
          "window.Telegram={WebApp:{platform:'test',initData:'" + auth +
          "',ready(){},expand(){},BackButton:{show(){},hide(){},onClick(){},offClick(){}},onEvent(){},offEvent(){}}};" });
      }
      if (url.origin !== origin || ["media", "image"].includes(request.resourceType())) return route.abort();
      if (url.pathname === "/api/torrents/telegram") {
        if (request.method() === "GET") return route.fulfill({ json: { botUsername: "Sarvnema_bot", maxBytes: 1500000000, partBytes: 50000000 } });
        if (request.headers()["content-type"] === "application/x-bittorrent") {
          return route.fulfill({ json: { ticket: "web-ticket", files } });
        }
        const data = request.postDataJSON();
        calls.push(data);
        if (data.action === "pair") return route.fulfill({ json: { code, expiresAt: Date.now() + 300000 } });
        if (data.action === "redeem") return data.code === "ABCDE23456"
          ? route.fulfill({ json: { ticket: "mini-ticket", files: [files[1]] } })
          : route.fulfill({ status: 400, json: { error: "expired" } });
        if (data.action === "start") return route.fulfill({ json: {
          job: "mock", state: "sent", received: 256, total: 256, parts: 1, sent: 1,
        } });
      }
      if (url.pathname.startsWith("/api/")) return route.abort();
      return route.continue();
    });
    await page.goto(origin + path, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.locator("[data-torrent-telegram]").first().click();
    return page;
  }
  const website = await open("/torrents", "en");
  await website.locator('dialog input[type="file"]').setInputFiles({
    name: "sample.torrent", mimeType: "application/x-bittorrent", buffer: Buffer.from("fixture-only"),
  });
  await website.locator("dialog select").selectOption("2");
  await website.locator("[data-telegram-pair]").click();
  assert.equal(await website.locator("[data-transfer-code]").inputValue(), code);
  assert.deepEqual(calls, [{ action: "pair", ticket: "web-ticket", index: 2 }]);
  assert.equal(await website.locator('dialog a[href="https://t.me/Sarvnema_bot"]').count(), 1);
  await website.locator("dialog select").selectOption("1");
  assert.equal(await website.locator("[data-transfer-code]").count(), 0);

  const app = await open("/mini-app", "fa");
  const input = app.locator("[data-transfer-code]");
  const preview = app.locator("[data-telegram-redeem]");
  await input.fill("23456-ABCDE");
  assert.ok(await preview.isDisabled());
  resolveSdk();
  await preview.click();
  await app.locator('dialog [role="alert"]').waitFor();
  assert.equal(await app.locator("[data-telegram-start]").count(), 0);
  await input.fill("abcde-۲۳۴۵۶");
  await preview.click();
  await app.locator('dialog select option[value="2"]').waitFor({ state: "attached" });
  assert.equal(await app.locator("dialog select option").count(), 1);
  assert.match(await app.locator("dialog select").innerText(), /notes\.pdf/);
  assert.deepEqual(calls.at(-1), { action: "redeem", code: "ABCDE23456", auth });
  assert.ok(!calls.some(call => call.action === "start"));
  const start = app.locator("[data-telegram-start]");
  assert.ok(await start.isDisabled());
  await app.locator('dialog input[type="checkbox"]').check();
  await start.click();
  await app.locator('[data-telegram-state="sent"]').waitFor();
  assert.deepEqual(calls.at(-1), { action: "start", ticket: "mini-ticket", index: 2, authorized: true, auth });
  assert.deepEqual(leaked, []);
});

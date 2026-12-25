import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const origin = process.env.APPS_TEST_ORIGIN;
const options = { skip: !origin || !process.env.PLAYWRIGHT_MODULE, timeout: 120000 };

async function watch(t, mobile = false) {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
  const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: mobile ? 390 : 1280, height: 850 },
    hasTouch: mobile, isMobile: mobile, serviceWorkers: "block",
  });
  const body = await readFile(new URL("./fixtures/player-video.mp4", import.meta.url));
  await page.route("**/*", route => {
    const request = route.request();
    if (request.resourceType() === "media") {
      const range = request.headers().range?.match(/^bytes=(\d+)-(\d*)$/);
      const start = Number(range?.[1] || 0);
      const end = Math.min(Number(range?.[2] || body.length - 1), body.length - 1);
      return route.fulfill({
        status: range ? 206 : 200, contentType: "video/mp4", body: body.subarray(start, end + 1),
        headers: { "accept-ranges": "bytes", ...(range ? { "content-range": `bytes ${start}-${end}/${body.length}` } : {}) },
      });
    }
    return request.resourceType() === "image" || new URL(request.url()).origin !== origin ? route.abort() : route.continue();
  });
  // A single-source title lets the stall test exercise a same-URL reconnect.
  await page.goto(origin + "/watch/tt0212338", { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction(() => document.querySelector("video.player")?.readyState >= 3);
  return page;
}

test("watch shortcuts work before focus, respect text fields and support Persian key layouts", options, async t => {
  const page = await watch(t);
  const player = page.locator("video.player");
  await page.evaluate(() => {
    const dock = document.createElement("dialog");
    dock.dataset.musicPlayerHost = "";
    dock.open = true;
    document.body.append(dock);
  });
  await page.keyboard.press("5");
  assert.equal(await player.evaluate(v => v.currentTime), 10);
  await page.keyboard.press("ArrowLeft");
  assert.equal(await player.evaluate(v => v.currentTime), 5);
  await page.keyboard.press("l");
  assert.equal(await player.evaluate(v => v.currentTime), 15);
  await page.keyboard.press("j");
  await page.keyboard.press("ArrowRight");
  assert.equal(await player.evaluate(v => v.currentTime), 10);
  await page.keyboard.press("ArrowDown");
  assert.equal(await player.evaluate(v => v.volume), .8);
  await page.locator("[data-player-feedback]").waitFor();
  await page.keyboard.press("ArrowUp");
  assert.equal(await player.evaluate(v => v.volume), .85);
  await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "پ", code: "KeyM", bubbles: true })));
  assert.equal(await player.evaluate(v => v.muted), true);
  await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "؟", code: "Slash", shiftKey: true, bubbles: true })));
  await page.locator("[data-player-settings] kbd").first().waitFor();
  await page.keyboard.press("Escape");
  await page.locator("[data-player-settings]").waitFor({ state: "detached" });
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.querySelector("video.player").paused);
  await page.keyboard.press("k");
  await page.waitForFunction(() => document.querySelector("video.player").paused);
  await page.keyboard.press("f");
  await page.waitForFunction(() => Boolean(document.fullscreenElement));
  await page.keyboard.press("f");
  await page.waitForFunction(() => !document.fullscreenElement);
  await page.evaluate(() => document.body.appendChild(document.createElement("input")).focus());
  await page.keyboard.type("k0m");
  assert.deepEqual(await player.evaluate(v => [v.paused, v.muted, v.currentTime >= 10]), [true, true, true]);
});

test("a silent playback stall reconnects at the same position once, then exposes recovery", options, async t => {
  const page = await watch(t);
  await page.locator("[data-player-center]").click();
  await page.waitForFunction(() => document.querySelector("video.player")?.currentTime > 1);
  const player = page.locator("video.player");
  const initial = await player.evaluate(video => {
    const position = video.currentTime;
    // A frozen clock can coexist with a playable buffer and no waiting event.
    Object.defineProperty(video, "currentTime", { value: position });
    video.dataset.frozen = "true";
    return { position, src: video.src };
  });
  await page.waitForFunction(({ position, src }) => {
    const video = document.querySelector("video.player");
    return video && !video.dataset.frozen && video.src === src && !video.paused && video.currentTime > position;
  }, initial, { timeout: 18000 });
  await player.evaluate(video => {
    Object.defineProperty(video, "error", { value: { code: 2, message: "test disconnection" } });
    video.dispatchEvent(new Event("error"));
  });
  await page.locator("[data-player-recovery]").waitFor({ timeout: 3000 });
});

test("touch skips and a midstream network error preserve progress on a single-source film", options, async t => {
  const page = await watch(t, true);
  const player = page.locator("video.player");
  await page.locator('[data-skip="10"]').tap();
  assert.equal(await player.evaluate(v => v.currentTime), 10);
  await page.locator('[data-skip="-10"]').tap();
  assert.equal(await player.evaluate(v => v.currentTime), 0);
  await page.locator("[data-player-center]").tap();
  await page.waitForFunction(() => document.querySelector("video.player")?.currentTime > 1);
  const position = await player.evaluate(video => {
    const time = video.currentTime;
    Object.defineProperty(video, "error", { value: { code: 2, message: "test disconnection" } });
    video.pause();
    video.dispatchEvent(new Event("pause"));
    video.dispatchEvent(new Event("error"));
    return time;
  });
  await page.waitForFunction(time => {
    const video = document.querySelector("video.player");
    return video && !video.error && !video.paused && video.currentTime > time;
  }, position, { timeout: 5000 });
  assert.equal(await page.locator("[data-player-recovery]").count(), 0);
});

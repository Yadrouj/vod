import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

const origin = process.env.APPS_TEST_ORIGIN;

function silentWave(seconds = 30) {
  const length = seconds * 16000;
  const bytes = Buffer.alloc(44 + length);
  bytes.write("RIFF"); bytes.writeUInt32LE(36 + length, 4); bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24); bytes.writeUInt32LE(16000, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36); bytes.writeUInt32LE(length, 40);
  return bytes;
}

test("Moein artist controls play, pause, filter and shuffle the visible songs on mobile and desktop", {
  skip: !origin || !process.env.PLAYWRIGHT_MODULE, timeout: 160000,
}, async t => {
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname));
  const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  t.after(() => browser.close());
  const wav = silentWave();

  for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 800 }]) {
    const page = await browser.newPage({ viewport, hasTouch: viewport.width < 700, serviceWorkers: "block" });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.resourceType() === "media" || url.pathname === "/api/music/media") {
        const start = Number(request.headers().range?.match(/^bytes=(\d+)/)?.[1] || 0);
        return route.fulfill({ status: 206, contentType: "audio/wav", body: wav.subarray(start),
          headers: { "accept-ranges": "bytes", "content-range": `bytes ${start}-${wav.length - 1}/${wav.length}` } });
      }
      return url.origin === origin && request.resourceType() !== "image" ? route.continue() : route.abort();
    });
    await page.goto(origin + "/music/artists/moein", { waitUntil: "domcontentloaded", timeout: 90000 });
    const hero = page.locator("[data-artist-hero]");
    const play = hero.locator("[data-artist-play]");
    const shuffle = hero.locator("[data-artist-shuffle]");
    const rows = page.locator("#artist-tracks [data-artist-track]");
    const player = page.locator("#persistent-music-player audio[data-native-queue]");
    await player.waitFor({ state: "attached" });
    assert.equal(await hero.locator("h1").innerText(), "معین");
    const ids = await rows.evaluateAll(items => items.map(item => item.dataset.artistTrack));
    assert.ok(ids.length > 1);
    for (const target of [play, shuffle, rows.first().getByRole("button")]) {
      const box = await target.boundingBox();
      assert.ok(box && box.height >= 44 && box.y >= 0 && box.y + box.height < viewport.height, "visible above fold");
      assert.ok(await target.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }), "control is not covered by the player");
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    const queue = () => player.evaluate(media => JSON.parse(media.dataset.nativeQueue).map(track => track.id));
    const waitForPlayback = id => page.waitForFunction(expected => {
      const media = document.querySelector("#persistent-music-player audio[data-native-queue]");
      const row = document.querySelector("[data-artist-track][data-playing=true]");
      return media && !media.paused && media.currentTime > 0 &&
        media.dataset.analyticsId === "music:" + (expected || row?.dataset.artistTrack);
    }, id);
    await play.click();
    await waitForPlayback(ids[0]);
    assert.deepEqual(await queue(), ids);
    await play.click();
    await page.waitForFunction(() => document.querySelector("#persistent-music-player audio[data-native-queue]")?.paused);
    await rows.nth(1).getByRole("button").click();
    await waitForPlayback(ids[1]);
    assert.equal((await queue())[0], ids[1]);
    const search = page.getByRole("textbox", { name: "جستجو در قطعه‌ها" });
    await search.fill("no-match-999999999");
    await page.waitForFunction(() => document.querySelector("[data-artist-play]")?.disabled);
    assert.ok(await shuffle.isDisabled());
    await search.fill("");
    await shuffle.click();
    await waitForPlayback();
    assert.deepEqual([...await queue()].sort(), [...ids].sort());
    assert.deepEqual(errors, []);
    await page.close();
  }
});

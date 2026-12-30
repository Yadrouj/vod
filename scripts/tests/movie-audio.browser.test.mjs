import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { pathToFileURL } from "node:url";

const origin = process.env.APPS_TEST_ORIGIN;
const options = { skip: !origin || !process.env.PLAYWRIGHT_MODULE, timeout: 135000 };
const episode = "https://dl5.sermoviedown.pw/Series/2026/Harry.Potter/S1/1080HD/Harry.Potter.S01E01.1080p.AMZN.WEB-DL.DDP5.1.H.264.Sermovie.mkv";
const watch = "/watch/tt13918446?play=1&resume=" + encodeURIComponent(episode);

async function setup(t, failHead = false) {
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname));
  const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  t.after(() => browser.close());
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options);
        if (String(url).includes("/player-codecs/")) window.testAudioWorker = this;
      }
    };
  });
  const body = await readFile(new URL("./fixtures/player-eac3.mkv", import.meta.url));
  const state = { failHead, requests: [], codecs: [], errors: [] };
  page.on("pageerror", error => state.errors.push(error.message));
  context.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === origin && url.pathname.startsWith("/player-codecs/")) {
      state.codecs.push({ file: url.pathname.split("/").at(-1), status: response.status() });
    }
  });
  await context.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (["dl5.sermoviedown.pw", "downloads.wizardingcenter.com"].includes(url.hostname)) {
      const headers = {
        "access-control-allow-origin": "*", "access-control-allow-methods": "GET, HEAD, OPTIONS",
        "access-control-allow-headers": "range", "access-control-expose-headers": "Content-Length, Content-Range, Accept-Ranges",
        "accept-ranges": "bytes", "content-type": "video/x-matroska", "cache-control": "no-store",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const range = request.headers().range;
      state.requests.push({ method: request.method(), url: request.url(), range });
      if (request.method() === "HEAD") {
        return state.failHead ? route.fulfill({ status: 503, headers })
          : route.fulfill({ status: 200, headers: { ...headers, "content-length": String(body.length) } });
      }
      if (request.method() !== "GET") return route.abort();
      const match = range?.match(/^bytes=(\d+)-(\d*)$/);
      if (!match) return route.fulfill({ status: 200, headers, body });
      const start = Number(match[1]);
      const end = Math.min(match[2] ? Number(match[2]) : body.length - 1, body.length - 1);
      if (start > end) return route.fulfill({ status: 416, headers: { ...headers, "content-range": "bytes */" + body.length } });
      return route.fulfill({ status: 206, body: body.subarray(start, end + 1), headers: {
        ...headers, "content-range": `bytes ${start}-${end}/${body.length}`, "content-length": String(end - start + 1),
      } });
    }
    if (url.protocol === "blob:" && url.origin === origin) return route.continue();
    if (url.origin !== origin || ["image", "media"].includes(request.resourceType())
        || url.pathname.startsWith("/api/music/media")) return route.abort();
    return route.continue();
  });
  const response = await page.goto(origin + watch, { waitUntil: "domcontentloaded", timeout: 80000 });
  assert.equal(response.status(), 200);
  return { page, state };
}

async function waitForVideo(page, state, mode) {
  try {
    await page.waitForFunction(expected => {
      const video = document.querySelector("video.player");
      return video?.dataset.audioMode === expected && video.videoWidth === 160 && !video.paused && video.currentTime > .05;
    }, mode, { timeout: 33000 });
  } catch (error) {
    const video = await page.locator("video.player").first().evaluate(v => ({
      mode: v.dataset.audioMode, time: v.currentTime, paused: v.paused, error: v.error?.message, ready: v.readyState,
    }), undefined, { timeout: 1500 }).catch(() => null);
    throw new Error("Playback failed " + JSON.stringify({ video, state }), { cause: error });
  }
}

// Measure the actual decoded waveform. A video clock and an AAC stream label
// alone cannot detect a downmix that accidentally dropped the center channel.
async function listen(page) {
  await page.locator("video.player").evaluate(async video => {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    const silent = context.createGain();
    silent.gain.value = 0;
    context.createMediaElementSource(video).connect(analyser).connect(silent).connect(context.destination);
    await context.resume();
    const samples = new Float32Array(analyser.fftSize);
    window.testMovieSignal = () => {
      analyser.getFloatTimeDomainData(samples);
      return samples.some(value => Math.abs(value) > .01);
    };
  });
}

async function soundAt(page, position) {
  await page.waitForFunction(start => {
    const video = document.querySelector("video.player");
    return video?.dataset.audioMode === "aac" && !video.paused && !video.seeking
      && video.currentTime >= start + .3 && video.currentTime < start + 7
      && video.getVideoPlaybackQuality().totalVideoFrames > 0 && window.testMovieSignal();
  }, position, { timeout: 11000 });
}

function verifyWorker(state) {
  assert.ok(state.codecs.some(item => item.file === "worker.js" && item.status === 200), JSON.stringify(state.codecs));
  assert.ok(state.codecs.some(item => /^libav(-jspi)?\.wasm$/.test(item.file) && item.status === 200), JSON.stringify(state.codecs));
  assert.ok(state.requests.some(item => item.method === "HEAD"));
  assert.ok(state.requests.some(item => item.method === "GET" && /^bytes=\d+-\d+$/.test(item.range)));
  assert.ok(state.requests.every(item => item.url === episode), "never switch episodes to recover audio");
  assert.deepEqual(state.errors, []);
}

test("watch page converts center-channel E-AC-3 locally and keeps decoded audio after forward and reverse seeks", options, async t => {
  const { page, state } = await setup(t);
  await waitForVideo(page, state, "aac");
  const video = page.locator("video.player");
  assert.match(await video.getAttribute("src"), /^blob:/);
  await listen(page);
  await soundAt(page, 0);
  for (const time of [38, 9]) {
    await video.evaluate(async (media, seconds) => {
      media.pause();
      media.currentTime = seconds;
      await media.play();
    }, time);
    await soundAt(page, time);
  }
  assert.equal(await page.locator("[data-player-recovery]").count(), 0);
  verifyWorker(state);
});

test("a midstream worker failure recovers sound at the same point and a repeat stops instead of playing silent Dolby", options, async t => {
  const { page, state } = await setup(t);
  await waitForVideo(page, state, "aac");
  const video = page.locator("video.player");
  await video.evaluate(media => { media.currentTime = 15; });
  await listen(page);
  await soundAt(page, 15);
  const before = await video.evaluate(media => {
    const before = { position: media.currentTime, src: media.src };
    window.testAudioWorker.dispatchEvent(new Event("error"));
    return before;
  });
  await page.waitForFunction(({ position, src }) => {
    const media = document.querySelector("video.player");
    return media && media.src && media.src !== src && !media.paused && media.currentTime >= position;
  }, before, { timeout: 15000 });
  assert.equal(await video.getAttribute("data-audio-mode"), "aac");
  await listen(page);
  await soundAt(page, before.position);
  await page.evaluate(() => window.testAudioWorker.dispatchEvent(new Event("error")));
  await page.locator("[data-player-recovery]").waitFor({ timeout: 3500 });
  assert.equal(state.requests.filter(request => request.method === "HEAD").length, 2);
  assert.equal(await video.getAttribute("data-audio-mode"), "aac");
  verifyWorker(state);
});

test("a slow AAC fragment does not trigger native recovery at the 10-second mark", options, async t => {
  const { page, state } = await setup(t);
  await waitForVideo(page, state, "aac");
  const video = page.locator("video.player");
  const src = await video.getAttribute("src");
  await video.evaluate(media => {
    Object.defineProperty(media, "currentTime", { configurable: true, value: media.currentTime });
    Object.defineProperty(media, "readyState", { configurable: true, value: HTMLMediaElement.HAVE_CURRENT_DATA });
    media.dispatchEvent(new Event("waiting"));
  });
  await page.waitForTimeout(12600);
  assert.equal(await video.getAttribute("src"), src);
  await video.evaluate(media => {
    delete media.currentTime;
    delete media.readyState;
    media.dispatchEvent(new Event("playing"));
  });
  await waitForVideo(page, state, "aac");
  verifyWorker(state);
});

test("a failed HEAD falls back to the same native movie and manual AAC retry resumes at the current position", options, async t => {
  const { page, state } = await setup(t, true);
  await waitForVideo(page, state, "original");
  const video = page.locator("video.player");
  assert.equal(await video.getAttribute("src"), episode);
  assert.ok(state.requests.some(item => item.method === "HEAD"));
  assert.ok(state.requests.some(item => item.method === "GET"));
  assert.equal(state.codecs.length, 0);
  await video.evaluate(media => { media.currentTime = 15; });
  await page.waitForFunction(() => {
    const media = document.querySelector("video.player");
    return !media.seeking && media.currentTime > 15.1;
  });
  state.failHead = false;
  await page.locator("[data-audio-help] button").click();
  await waitForVideo(page, state, "aac");
  assert.ok(await video.evaluate(media => media.currentTime >= 15), "restore playback position before resuming");
  await listen(page);
  await soundAt(page, 15);
  verifyWorker(state);
});

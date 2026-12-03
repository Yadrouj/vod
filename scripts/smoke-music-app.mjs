import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const origin = process.env.LOAD_BASE_URL || "http://localhost:3004";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const rain = "/music/collections/iranian-rain";
const ids = ["roz-4857db8548bdd0", "meloobit-6ee5b90801bbab"];
const devSocket = /\/_next\/webpack-hmr(?:\?|$)/;

try {
  const app = await browser.newPage({
    viewport: { width: 390, height: 844 },
    userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 SarvNemaAndroid/0.1",
    hasTouch: true, isMobile: true, reducedMotion: "reduce",
  });
  app.setDefaultTimeout(45_000);
  app.on("pageerror", error => console.error("App page error:", error.message));
  // Tests run against a local dev server; don't let file watcher reloads
  // interrupt the flow. Production does not open this socket.
  await app.routeWebSocket(devSocket, () => {});
  await app.route("https://**/*", route => route.abort());
  await app.route("**/media/img/**", route => route.abort());
  const status = await app.goto(origin + "/music", { waitUntil: "load", timeout: 90_000 });
  assert.equal(status.status(), 200);
  await app.locator("html[data-app-installed]").waitFor({ state: "attached" });
  await app.locator(".music-section-tabs").waitFor();
  assert.equal(await app.locator("[data-site-footer]:visible").count(), 0);
  const dock = await app.locator(".app-mobile-nav").boundingBox();
  assert.ok(dock && dock.width >= 389 && dock.y + dock.height >= 843, "installed navigation touches the viewport edges");
  await app.locator(".app-nav-search").click();
  const dialog = app.locator("dialog[data-responsive-dialog][open]");
  await dialog.waitFor();
  const bounds = await dialog.boundingBox();
  assert.ok(bounds && bounds.width >= 389 && bounds.height >= 840, "search fills the viewport");
  await dialog.locator("input").first().fill("ABBA");
  await dialog.getByText("ABBA", { exact: true }).first().waitFor();
  console.log("PASS installed app: footer hidden, edge-to-edge navigation and music search");

  const wav = Buffer.alloc(44 + 8000 * 20 * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
  await app.route("**/api/music/media?**", route => route.fulfill({ status: 200, contentType: "audio/wav", body: wav }));
  const playlist = await app.goto(origin + rain, { waitUntil: "domcontentloaded", timeout: 90_000 });
  assert.equal(playlist.status(), 200);
  for (const id of ids) {
    const row = app.locator(`li:has(a[href="/music/${id}"])`).first();
    await row.getByRole("button").click();
    await app.waitForFunction(playingId => [...document.querySelectorAll("audio")].some(audio =>
      audio.dataset.analyticsId === "music:" + playingId && !audio.paused && audio.currentTime > 0.1), id);
  }
  assert.ok(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  console.log("PASS Rain playlist: both tracks play in order with browser media fixtures; no horizontal overflow");

  const web = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await web.routeWebSocket(devSocket, () => {});
  await web.route("https://**/*", route => route.abort());
  await web.route("**/media/img/**", route => route.abort());
  await web.goto(origin + "/music", { waitUntil: "domcontentloaded", timeout: 90_000 });
  await web.locator("[data-site-footer]").waitFor();
  console.log("PASS desktop web: footer remains available");
} finally {
  await browser.close();
}

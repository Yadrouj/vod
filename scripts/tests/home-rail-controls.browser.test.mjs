import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

const origin = process.env.APPS_TEST_ORIGIN;
const playwright = process.env.PLAYWRIGHT_MODULE;

// Use trusted input, since dispatchEvent(new WheelEvent(...)) does not scroll.
async function swipe(page, x, y, sign) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, offset) => cdp.send("Input.dispatchTouchEvent", {
    type, touchPoints: type === "touchEnd" ? [] : [{ x: x + sign * offset, y }],
  });
  try {
    await send("touchStart", 80);
    for (let offset = 60; offset >= -80; offset -= 20) {
      await send("touchMove", offset);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
    }
    await send("touchEnd", 0);
  } finally { await cdp.detach(); }
}

async function exercise(page, locale, width) {
  const mobile = width < 761;
  const rtl = locale === "fa";
  const sign = rtl ? -1 : 1;
  const forward = rtl ? "ArrowLeft" : "ArrowRight";
  const back = rtl ? "ArrowRight" : "ArrowLeft";
  const context = locale + " " + width + "px";
  // Avoid binding the test to a particular day's list of recommended titles.
  const row = page.locator(".home-stack .poster-rail-viewport:has(> .poster-rail > .poster:nth-child(10))").first();
  const rail = row.locator(":scope > .poster-rail");
  const next = row.locator(rtl ? ".poster-rail-arrow-left" : ".poster-rail-arrow-right");
  const previous = row.locator(rtl ? ".poster-rail-arrow-right" : ".poster-rail-arrow-left");
  const cards = rail.locator("a.poster");
  // The streamed cards are visible before React has attached the controls.
  await next.waitFor({ state: "visible", timeout: 90000 });
  await page.evaluate(() => document.fonts.ready);
  const blocked = await page.locator(".home-stack [data-film-track]").evaluateAll(tracks =>
    tracks.filter(track => track.scrollWidth > track.clientWidth + 1 &&
      !["auto", "scroll"].includes(getComputedStyle(track).overflowX)).map(track => track.className));
  assert.deepEqual(blocked, [], context + " overflowing rows must accept native gestures");
  const center = async () => {
    await rail.evaluate(node => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await rail.hover({ trial: true });
    const box = await rail.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
  };
  const id = await rail.getAttribute("id");
  const position = () => rail.evaluate(node => Math.abs(node.scrollLeft));
  const waitPosition = async (minimum, maximum = 1e6) => {
    await page.waitForFunction(({ id, sign, minimum, maximum }) => {
      const rail = document.getElementById(id);
      const x = rail?.scrollLeft * sign;
      return x >= minimum && x <= maximum;
    }, { id, sign, minimum, maximum }, { timeout: 6000 });
  };
  const { x: centerX, y: centerY, box } = await center();
  const max = await rail.evaluate(node => node.scrollWidth - node.clientWidth);
  assert.ok(max > 200, context + " must overflow in one row");
  assert.ok(box.x >= 0 && box.x + box.width <= width + 1, context + " fits viewport");
  assert.equal(await rail.evaluate(node => getComputedStyle(node).direction), rtl ? "rtl" : "ltr");
  const arrow = await next.boundingBox();
  assert.ok(rtl ? arrow.x < centerX : arrow.x > centerX, context + " next button on the forward edge");
  assert.ok(await next.getAttribute("aria-label"));
  assert.ok(await next.locator("svg").isVisible());
  assert.equal(await rail.evaluate(node => node.tabIndex), 0);

  await page.mouse.move(centerX, centerY);
  const initialY = await page.evaluate(() => scrollY);
  await page.mouse.wheel(250 * sign, 0);
  await waitPosition(100);
  await previous.waitFor({ state: "visible" });
  assert.ok(Math.abs((await page.evaluate(() => scrollY)) - initialY) <= 3, context + " trackpad stays in row");
  const before = await position();
  await previous.click();
  await waitPosition(0, before - 60);
  const after = await position();
  await next.click();
  await waitPosition(after + 60);

  await rail.focus();
  await page.keyboard.press("Home");
  await waitPosition(0, 5);
  await page.keyboard.press(forward);
  await waitPosition(90);
  await page.keyboard.press(back);
  await waitPosition(0, 5);
  await page.keyboard.press("End");
  await waitPosition(max - 5);
  await page.keyboard.press("Home");
  await waitPosition(0, 5);
  await cards.first().focus();
  await page.keyboard.press(forward);
  assert.ok(await cards.nth(1).evaluate(node => document.activeElement === node), context + " next poster focused");
  await page.keyboard.press(back);
  assert.ok(await cards.first().evaluate(node => document.activeElement === node), context + " previous poster focused");

  const point = await center();
  await page.mouse.move(point.x, point.y);
  const start = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 200);
  await page.waitForFunction(y => scrollY > y + 100, start, { timeout: 6000 });
  const { x, y } = await center();
  if (mobile) {
    await swipe(page, x, y, sign);
    await waitPosition(75);
  } else {
    // Start on a real link so a drag that also follows the link fails here.
    const card = await cards.nth(2).boundingBox();
    const startX = card.x + card.width / 2;
    await page.mouse.move(startX, y);
    await page.mouse.down();
    await page.mouse.move(startX - sign * 180, y, { steps: 12 });
    await page.mouse.up();
    await waitPosition(120);

    // With default motion enabled, presses can arrive before the first
    // animation frame. Each key and each click must still advance one card.
    await rail.focus();
    await page.keyboard.press("Home");
    await waitPosition(0, 1);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const step = await rail.evaluate(node => {
      const root = document.documentElement;
      if (getComputedStyle(root).scrollBehavior === "smooth" && root.dataset.scrollBehavior !== "smooth")
        throw Error("Next.js needs the scroll override for immediate route transitions");
      if (getComputedStyle(node).scrollBehavior !== "smooth") throw Error("Expected animated scrolling");
      return node.firstElementChild.offsetWidth + parseFloat(getComputedStyle(node).columnGap);
    });
    const expected = Math.min(max, 4 * step);
    for (let i = 0; i < 4; i++) await page.keyboard.press(forward);
    await waitPosition(expected - 1, expected + 1);
    const previousBox = await previous.boundingBox();
    for (let i = 0; i < 4; i++) await page.mouse.click(previousBox.x + previousBox.width / 2, previousBox.y + previousBox.height / 2);
    await waitPosition(0, 1);
  }
  assert.equal(new URL(page.url()).pathname, "/");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
}

test("home poster rows support buttons, keyboard, trackpad, mouse drag, mobile swipe and vertical scrolling", {
  skip: !origin || !playwright, timeout: 240000,
}, async t => {
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname));
  const { chromium } = await import(pathToFileURL(playwright).href);
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  t.after(() => browser.close());
  for (const locale of ["fa", "en"]) {
    for (const width of [1280, 700, 390]) {
      await t.test(locale + " at " + width + "px", async () => {
        const page = await browser.newPage({
          viewport: { width, height: 844 }, isMobile: width < 761, hasTouch: width < 761,
          serviceWorkers: "block", reducedMotion: "reduce",
        });
        try {
          await page.context().addCookies([{ name: "vod_locale", value: locale, url: origin }]);
          await page.route("**/*", route => {
            const request = route.request(), url = new URL(request.url());
            if (url.origin !== origin || ["media", "image"].includes(request.resourceType()) ||
                url.pathname.startsWith("/api/")) return route.abort();
            return route.continue();
          });
          const response = await page.goto(origin, { waitUntil: "domcontentloaded", timeout: 90000 });
          assert.equal(response.status(), 200);
          await exercise(page, locale, width);
        } finally { await page.close(); }
      });
    }
  }
});

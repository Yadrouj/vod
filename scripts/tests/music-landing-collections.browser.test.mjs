import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';
const origin = process.env.APPS_TEST_ORIGIN;

test('music landing has distinct rails and all five playable collection pages on mobile and desktop', {
  skip: !origin || !process.env.PLAYWRIGHT_MODULE, timeout: 180000,
}, async () => {
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(origin).hostname));
  const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser = await chromium.launch({ channel: 'chrome' });
  const ids = ['lori', 'mazandarani', 'kurmanji', 'ai', 'bakhtiari'];
  await mkdir('.media-cache/music-collection-check', { recursive: true });
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, isMobile: width < 760, hasTouch: width < 760, serviceWorkers: 'block' });
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => route.request().resourceType() === 'image' || new URL(route.request().url()).origin !== origin ? route.abort() : route.continue());
      await page.goto(origin + '/music', { waitUntil: 'domcontentloaded' });
      // A streamed Suspense segment can coexist briefly with its hidden shell.
      // Assert against the user-visible landmark, not React's transport DOM.
      const section = page.getByRole('region',{name:'آواهای محلی و کشف‌های تازه',exact:true});
      await section.waitFor();
      for (const id of ids) assert.equal(await section.locator(`a[href="/music/collections/regional-${id}"]`).count(), 1);
      const cards = page.locator('a.music-card');
      assert.ok(await cards.count() > 36);
      const urls = await cards.evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
      assert.equal(new Set(urls).size, urls.length, 'a song does not repeat across rails');
      const featured = await page.locator('section[aria-label="دو اجرای خداحافظ ای جوانی من"] a[href^="/music/"]').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
      assert.ok(featured.every(url => !urls.includes(url)), 'requested performances are not repeated in a rail');
      if (width === 1440) {
        const hero = page.locator('section[aria-label="کشف موسیقی"]');
        const slides = new Set();
        for (let slide = 0; slide < 8; slide++) {
          const url = await hero.locator('a[aria-label^="پخش "]').getAttribute('href');
          assert.ok(!urls.includes(url) && !featured.includes(url), 'hero recordings do not repeat below');
          slides.add(url);
          await hero.getByRole('button', { name: 'انتخاب قطعه بعدی' }).click();
        }
        assert.equal(slides.size, 8);
      }
      assert.equal(await page.getByRole('heading', { name: 'تازه‌های این هفته', exact: true }).count(), 0);
      assert.equal(await page.getByRole('heading', { name: 'جدیدترین آهنگ‌ها', exact: true }).count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await section.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `.media-cache/music-collection-check/collections-${width}.png` });
      if (width === 390) for (const id of ids) {
        await page.goto(`${origin}/music/collections/regional-${id}`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('heading', { level: 1 }).waitFor();
        assert.ok(await page.locator('a[href^="/music/regional-"]').count() > 0);
        assert.ok(await page.getByRole('button', { name: /پخش/ }).count() > 0);
        assert.ok(await page.locator('a[target="_blank"]').count() > 0, 'original publisher is credited');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      }
      assert.deepEqual(errors, []); await page.close();
    }
  } finally { await browser.close(); }
});

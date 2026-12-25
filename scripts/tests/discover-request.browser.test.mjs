import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const origin = process.env.APPS_TEST_ORIGIN;
const options = { skip: !origin || !process.env.PLAYWRIGHT_MODULE, timeout: 120000 };

test('discovery opens from home, finds a real title and hands off the query to a private request', options, async t => {
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname));
  const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  for (const [width, locale, phrase] of [[390, 'fa', 'هری پاتر'], [1360, 'en', 'Harry Potter']]) {
    const page = await browser.newPage({ viewport: { width, height: 840 }, serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.context().addCookies([{ name:'vod_locale', value:locale, url:origin }]);
    await page.route('**/*', route => {
      const req = route.request();
      if (['image', 'media'].includes(req.resourceType()) || new URL(req.url()).origin !== origin) return route.abort();
      return route.continue();
    });
    await page.goto(origin, { waitUntil:'domcontentloaded', timeout:60000 });
    const input = page.locator('[data-search-surface] input[name=q]:visible');
    await input.fill(phrase);
    await input.press('Enter');
    await page.waitForURL('**/discover?**');
    await page.locator('a[href="/tt13918446"]').first().waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('nav [href*="kind=series"]').first().click();
    await page.waitForURL('**/discover?kind=series**');
    await page.locator('a[href^="/request?kind=series"]').first().click();
    await page.waitForURL('**/request?kind=series**');
    assert.equal(await page.locator('input[name=title]').inputValue(), phrase);
    assert.equal(await page.locator('input[name=kind]:checked').inputValue(), 'series');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const title = page.locator('input[name=title]');
    await title.focus();
    const style = await title.evaluate(input => {
      const css = getComputedStyle(input);
      return [css.borderWidth, css.borderColor, css.boxShadow];
    });
    assert.ok(style[0] === '0px' || style[1] === 'rgba(0, 0, 0, 0)');
    assert.notEqual(style[2], 'none');
    assert.deepEqual(errors, []);
    await page.close();
  }
});

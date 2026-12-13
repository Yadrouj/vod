import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { connect } from 'node:net';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

const upstream = process.env.ACCESS_TEST_ORIGIN;

// Exercise the real custom HTTP handler without changing DNS or contacting either live host.
test('new address, install shortcuts and responsive headers', { skip: !upstream }, async t => {
  assert.match(upstream, /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/);
  const server = createServer((req, res) => {
    const headers = { ...req.headers };
    if (req.url.split('?')[0] === '/') headers.host = 'sarvnema.ir';
    const proxy = request(upstream, { method: req.method, path: req.url, headers }, reply => {
      res.writeHead(reply.statusCode, reply.headers);
      reply.pipe(res);
    });
    proxy.on('error', () => res.writeHead(502).end());
    req.pipe(proxy);
  });
  // Next dev waits for the local HMR connection before hydrating the page.
  server.on('upgrade', (req, socket, head) => {
    if (!req.url.startsWith('/_next/')) return socket.destroy();
    const tunnel = connect(Number(new URL(upstream).port), new URL(upstream).hostname, () => {
      tunnel.write('GET ' + req.url + ' HTTP/1.1\r\n' +
        Object.entries(req.headers).map(([k,v]) => k + ': ' + v).join('\r\n') + '\r\n\r\n');
      tunnel.write(head);
      socket.pipe(tunnel).pipe(socket);
    });
    tunnel.on('error', () => socket.destroy());
    socket.on('error', () => tunnel.destroy());
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const local = 'http://127.0.0.1:' + server.address().port;
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(45000);
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message.slice(0, 400)); });
  const folder = '.media-cache/access-notice';
  await mkdir(folder, { recursive: true });
  const alias = 'https://sarvnema.zambeel.ir';
  await page.context().addCookies([{url:local, name:'vod_locale', value:'fa'}]);
  await page.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === alias && req.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: 'arrived' });
    if (url.origin !== local) return route.abort();
    if (['image','media'].includes(req.resourceType())) return route.abort();
    return route.continue();
  });
  const suffix = '/?q=%D8%B3&genre=a&genre=b#popular-imdb';
  await page.goto(local + suffix, { waitUntil: 'domcontentloaded' });
  const dialog = page.locator('dialog[open][data-responsive-dialog]');
  await dialog.getByRole('button', { name: 'توقف', exact: true }).click();
  assert.deepEqual(await dialog.locator('a').evaluateAll(links => links.map(a => a.href)),
    ['android-mobile','ios','android-tv'].map(anchor => alias + '/apps#' + anchor));
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().width <= innerWidth));
    await page.screenshot({path: folder + '/notice-' + width + '.png'});
  }
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'detached'});
  assert.ok((await page.context().cookies()).some(c => c.name === 'sn_access_v1'));
  const checkHeader = async selector => {
    const header = page.locator(selector).first();
    await header.locator('a[href="/apps"]').waitFor();
    for (const width of [320, 375, 390, 391, 430, 480, 760, 761, 1024, 1440]) {
      await page.setViewportSize({width,height:800});
      const boxes = await header.evaluate(el => [...el.children].map(c => c.getBoundingClientRect().toJSON()).filter(b => b.width && b.height));
      for (const [i,a] of boxes.entries()) {
        assert.ok(a.left >= -1 && a.right <= width + 1, selector + ' overflow at ' + width);
        for (const b of boxes.slice(i+1)) {
          assert.ok(Math.min(a.right,b.right)-Math.max(a.left,b.left) <= 1 || Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top) <= 1, selector + ' overlap at ' + width);
        }
      }
      if ([320,390,1440].includes(width)) await header.screenshot({path: folder + '/header-' + selector + '-' + width + '.png'});
    }
  };
  await checkHeader('header.gradient-menu');
  await page.context().clearCookies({name:'sn_access_v1'});
  await page.goto(local + '/?from=home#featured', { waitUntil: 'domcontentloaded' });
  await dialog.getByRole('button', { name: 'ورود به نشانی جدید' }).click();
  await page.waitForURL(alias + '/?from=home#featured');
  assert.equal(page.url(),alias + '/?from=home#featured');
  await page.context().clearCookies();
  await page.context().addCookies([{url:local, name:'vod_locale', value:'en'}]);
  await page.goto(local + '/', { waitUntil: 'domcontentloaded' });
  await dialog.getByRole('button', {name:'Go to the new site'}).waitFor();
  await page.waitForURL(alias + '/', { timeout: 16000 });
  for (const [path, selector] of [['/music','header.music-landing-topbar'], ['/browse','header.topbar']]) {
    await page.goto(local + path, { waitUntil: 'domcontentloaded' });
    await checkHeader(selector);
  }
  assert.deepEqual(errors, []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expandDonyayeFolders } from '../expand-donyaye-folders.mjs';
import { DONYAYE_ARCHIVE_URL } from '../../lib/donyaye-link-updates.mjs';
import { publishedDonyayeUrl } from '../../lib/donyaye-publisher.mjs';

const host = 'https://dls4.farsi-servicesapi.icu/dl8';
const id = 'tt0944947';
const parent = n => '/DonyayeSerial/series2/' + id + '/SoftSub/S' + String(n).padStart(2, '0') + '/';
const html = (text = '<a href="720p.BluRay/">720p</a>') => new Response(text, { headers: { 'content-type': 'text/html; charset=UTF-8' } });
const load = async file => JSON.parse(await readFile(file, 'utf8'));
const save = (file, value) => writeFile(file, JSON.stringify(value));

async function fixture(t, count = 1) {
  const dir = await mkdtemp(path.join(tmpdir(), 'sn-folders-'));
  t.after(async () => {
    assert.equal(path.dirname(dir), path.resolve(tmpdir()));
    assert.ok(path.basename(dir).startsWith('sn-folders-'));
    await rm(dir, { recursive: true, force: true });
  });
  const file = path.join(dir, 'publisher.json');
  const catalog = path.join(dir, 'catalog.json');
  const cacheFile = path.join(dir, 'cursor.json');
  const entries = {};
  const links = [];
  for (let i = 1; i <= count; i++) {
    const key = parent(i) + '1080p.BluRay';
    entries[key] = [id, host + key];
    const marker = 'Show.S' + String(i).padStart(2, '0') + 'E01.720p.mkv';
    links.push({ url: 'https://dls5.aparatchi-dlcenter.top' + parent(i) + '720p.BluRay/' + marker });
  }
  const index = { version: 1, sourceUrl: DONYAYE_ARCHIVE_URL, entries };
  await save(file, index);
  await save(catalog, { items: [{ imdbCode: id, links }] });
  const run = (fetchImpl, extra = {}) => expandDonyayeFolders({ file, catalog, cacheFile, fetchImpl, sleep: async () => {}, ...extra });
  return { file, catalog, cacheFile, run, index, links };
}

test('only direct, listed, needed folders expand, preserving origin disk prefixes and existing conflicts', async t => {
  const { file, catalog, run, index, links } = await fixture(t);
  const key = parent(1) + '720p.BluRay';
  const conflict = parent(1) + '480p.BluRay';
  index.entries[conflict] = null;
  await save(file, index);
  const original = links[0].url;
  const variants = ['480p.BluRay', '720p.Web-DL', '1080p.Web-DL', 'DVDRip'];
  await save(catalog, { items: [{ imdbCode: id, links, f2myExtraLinks: variants.map(name => ({ url: original.replace('720p.BluRay', name) })) }] });
  const calls = [];
  const report = await run(async (url, opts) => {
    calls.push([url, opts.redirect]);
    return html('<a href="720p.BluRay/">720p</a><a href="480p.BluRay/">480p</a><a href="../Dubbed/720p.Web-DL/">other</a>' +
      '<a href="1080p.Web-DL/?token=a">query</a><a href="https://elsewhere.invalid/DVDRip/">untrusted</a>' +
      '<a href="2160p.BluRay/">unneeded</a><!-- <a href="DVDRip/">hidden</a> -->' +
      '<a data-href="DVDRip/">not an anchor</a><script>"<a href=\'DVDRip/\'>"</script>');
  });
  assert.deepEqual(calls, [[host + parent(1), 'manual']]);
  assert.equal(report.added, 1);
  const result = await load(file);
  assert.deepEqual(result.entries, { ...index.entries, [key]: [id, host + key] });
  assert.equal(publishedDonyayeUrl(original, result, id), host + key + '/Show.S01E01.720p.mkv');
});

test('publisher XHTML directory pages work but arbitrary XML and external bases are ignored', async t => {
  const { run } = await fixture(t);
  const page = (type, base = '') => new Response('<?xml version="1.0"?>' + base + '<a href="720p.BluRay/">720p</a>',
    { headers: { 'content-type': type } });
  assert.equal((await run(async () => page('application/xml'))).rejected, 1);
  assert.equal((await run(async () => page('application/xhtml+xml', '<base href="https://outside.invalid/">'))).rejected, 1);
  const live = await run(async () => page('application/xhtml+xml; charset=UTF-8'));
  assert.equal(live.added, 1);
  assert.equal(live.rejected, 0);
});

test('a proven hostname move retains unexpired exact season listings, including disk prefixes', async t => {
  const { file, run, index, links } = await fixture(t);
  assert.equal((await run(async () => html())).added,1);
  const next = JSON.parse(JSON.stringify(index).replaceAll('farsi-servicesapi.icu','hospital-fooriapi.icu'));
  next.deliveryCheck = {hosts:['dls4.hospital-fooriapi.icu']};
  await save(file,next);
  const report = await run(async () => assert.fail('unnecessary directory request'));
  assert.equal(report.reused,1);
  assert.equal(report.requested,0);
  const updated = await load(file);
  const target = host.replace('farsi-servicesapi.icu','hospital-fooriapi.icu') + parent(1) + '720p.BluRay/Show.S01E01.720p.mkv';
  assert.equal(publishedDonyayeUrl(links[0].url,updated,id),target);
});

test('cache survives a rebuilt index only while the same published parent is trusted, and expires after 14 days', async t => {
  const { file, cacheFile, run, index } = await fixture(t);
  assert.equal((await run(async () => html())).added, 1);
  await save(file, index);
  const cached = await run(async () => html(), { limit: 0 });
  assert.equal(cached.reused, 1);
  const state = await load(cacheFile);
  state.pages[host + parent(1)].checkedAt -= 15 * 86400000;
  await save(cacheFile, state);
  assert.equal((await run(async () => html(), { limit: 0 })).reused, 0);
  assert.deepEqual((await load(file)).entries, index.entries);
  await run(async () => html());
  await save(file, JSON.parse(JSON.stringify(index).replace('dls4.', 'dls7.')));
  assert.equal((await run(async () => html(), { limit: 0 })).reused, 0);
});

test('conflicts, restricted titles, owner changes and untrusted siblings never trigger an HTTP request', async t => {
  const { file, catalog, run, index, links } = await fixture(t);
  const key = parent(1) + '1080p.BluRay';
  for (const sibling of ['https://dls8.farsi-servicesapi.icu', 'http://dls4.farsi-servicesapi.icu', 'https://user@dls4.farsi-servicesapi.icu', host + '/x']) {
    await save(file, { ...index, entries: { [key]: [id, sibling + key] } });
    assert.equal((await run(async () => html())).requested, 0);
  }
  await save(file, index);
  for (const item of [{ imdbCode: id, title: 'Paris Has Fallen' }, { imdbCode: 'tt1111111' }]) {
    await save(catalog, { items: [{ ...item, links }] });
    assert.equal((await run(async () => html())).requested, 0);
  }
  await save(catalog, { items: [{ imdbCode: id, links }] });
  index.entries[parent(1) + '480p.BluRay'] = [id, 'https://dls3.farsi-servicesapi.icu' + parent(1) + '480p.BluRay'];
  await save(file, index);
  assert.equal((await run(async () => html())).requested, 0);
});

test('bounded workers rotate after failures and do not follow redirects, oversized responses or stale writers', async t => {
  const { file, index, run } = await fixture(t, 6);
  let active = 0, max = 0;
  const delays = [], calls = [];
  const report = await run(async url => {
    max = Math.max(max, ++active);
    calls.push(url);
    await new Promise(resolve => setTimeout(resolve, 8));
    active--;
    return url === host + parent(1) ? html('x'.repeat(524289)) : new Response(null, { status: 302, headers: { location: 'https://outside.invalid/' } });
  }, { limit: 4, sleep: async ms => delays.push(ms) });
  assert.equal(max, 3);
  assert.equal(report.rejected, 4);
  assert.ok(delays.length && delays.every(ms => ms === 300));
  assert.deepEqual((await load(file)).entries, index.entries);
  const next = [];
  await run(async url => { next.push(url); return html(); }, { limit: 1 });
  assert.deepEqual(next, [host + parent(5)]);
  const replacement = { ...index, revision: 2 };
  await assert.rejects(run(async () => { await save(file, replacement); return html(); }, { limit: 1 }), /index changed/);
  assert.deepEqual(await load(file), replacement);
  await assert.rejects(run(async () => html(), { deadline: Date.now() - 5 }), /Deadline/);
});

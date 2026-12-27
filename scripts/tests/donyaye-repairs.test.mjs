import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { applyDonyayeLinkUpdates, donyayeLinkKey, isDonyayePublisherSource, mergeDonyayeUpdateSets, resolveDonyayeDownloadUrl } from '../../lib/donyaye-link-updates.mjs';
import { probeDonyayeMedia } from '../donyaye-link-health.mjs';
import { refreshDonyayeLinks } from '../refresh-donyaye-links.mjs';
import { mergeItem } from '../merge-vod-source-stream.mjs';
import { publisherIndex } from '../../lib/donyaye-publisher.mjs';

const id = 'tt1155056';
const makeUrl = host => `https://${host}/DonyayeSerial/movies/2009/${id}/SoftSub/Film.1080p.mkv`;
const oldUrl = makeUrl('dls3.aparatchi-dlcenter.top');
const goodUrl = makeUrl('dls4.varzeshha3-uploader.top');
const checkedAt = new Date().toISOString();
const link = { url: goodUrl, label: '1080p', quality: '1080p', group: 'SoftSub', size: null, release: 'BluRay', verifiedAt: checkedAt };
const item = { id, imdbCode: id, title: 'Fixture film', type: 'movie', links: [{ ...link, url: oldUrl }], groups: ['SoftSub'], qualities: ['1080p'] };
const manifest = patch => ({ version: 1, items: { [id]: patch } });
const publisher = { sourceUrl: 'https://dls2.farsi-servicesapi.icu/DonyayeSerial/donyaye_serial_all_archive.html', scrapedAt: checkedAt };

test('the current publisher family admits only the observed leaf hosts and default ports', async () => {
  assert.equal(isDonyayePublisherSource(publisher.sourceUrl), true);
  for (const family of ['farsi-servicesapi.icu', 'hospital-fooriapi.icu']) {
    for (const shard of ['', '2', '3', '4', '5', '6', '7', '9']) {
      const url = makeUrl('dls' + shard + '.' + family);
      assert.equal(donyayeLinkKey(url), donyayeLinkKey(oldUrl));
    }
    for (const prefix of ['user@dls2', 'user:pass@dls', 'dls1', 'dls8', 'dls29', 'dls02', 'foo.dls2', 'dls2.fake']) {
      assert.equal(donyayeLinkKey(makeUrl(prefix + '.' + family)), null);
    }
    for (const suffix of [':8080', '.example', '.']) {
      const host = 'dls2.' + family + suffix;
      const url = makeUrl(host);
      assert.equal(donyayeLinkKey(url), null);
      assert.equal(isDonyayePublisherSource(publisher.sourceUrl.replace('dls2.farsi-servicesapi.icu', host)), false);
      assert.equal((await probeDonyayeMedia(url, { fetchImpl: () => assert.fail('invalid host contacted') })).state, 'invalid-source');
    }
  }
});

test('nightly checks choose the indexed delivery host even while archive HTML lists its predecessor', async t => {
  const titleDir = await mkdtemp(path.join(tmpdir(), 'donyaye-relocation-'));
  t.after(() => rm(titleDir, { recursive:true, force:true }));
  await writeFile(path.join(titleDir, id+'.json'), JSON.stringify(item));
  const current = makeUrl('dls4.hospital-fooriapi.icu');
  const source = {...publisher, items:[{...item,links:[{...link,url:makeUrl('dls4.farsi-servicesapi.icu')}]}]};
  const index = publisherIndex({...publisher, items:[{...item,links:[{...link,url:current}]}]});
  const calls = [];
  const { updates } = await refreshDonyayeLinks(source, { titleDir,publisher:index,probe:async url => {
    calls.push(url);
    return url === current ? {state:'verified',checkedAt,finalUrl:url} : {state:'missing'};
  }});
  assert.deepEqual(calls, [oldUrl, oldUrl, current]);
  assert.equal(resolveDonyayeDownloadUrl(oldUrl,updates),current);
});

test('a publisher replacement needs a complete initial range and media signature', async () => {
  const body = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.alloc(1020)]);
  const probe = (status, range, bytes = body) => probeDonyayeMedia(goodUrl, {
    requireRange: true, fetchImpl: async () => new Response(bytes, { status, headers: {
      'content-range': range, 'content-length': String(bytes.length),
    } }),
  });
  const valid = 'bytes 0-1023/90000000';
  assert.equal((await probe(206, valid)).state, 'verified');
  assert.equal((await probe(200, valid)).state, 'unverified');
  assert.equal((await probe(206, 'bytes 10-1033/90000000')).state, 'unverified');
  assert.equal((await probe(206, 'bytes 0-1023/1024')).state, 'unverified');
  assert.equal((await probe(206, valid, body.subarray(0, 8))).state, 'unverified');
  assert.equal((await probe(206, valid, Buffer.alloc(1024))).state, 'unverified');
});

test('the observed current delivery generation keeps file identity without trusting lookalike domains', async () => {
  const current = makeUrl('dls4.irankala-dlhost-th.top');
  assert.equal(donyayeLinkKey(current), donyayeLinkKey(oldUrl));
  assert.equal(donyayeLinkKey(current.replace('.top/', '.top.attacker.example/')), null);
  let calls=0;
  const checked=await probeDonyayeMedia(current,{fetchImpl:async()=>{calls++;return new Response(Buffer.from('1a45dfa3000000000000000000000000','hex'),{status:206});}});
  assert.equal(calls,1);assert.equal(checked.state,'verified');
  const next={...link,url:current};
  assert.equal(applyDonyayeLinkUpdates(item,manifest({replacements:[{fromUrl:oldUrl,link:next}]})).links[0].url,current);
});

test('verified patches repair only the observed URL and preserve metadata and unrelated providers', () => {
  const original = { ...item, links: [{ ...item.links[0], season: 2, episode: 3 }, { url: 'https://other.example/film.mp4' }] };
  const snapshot = structuredClone(original);
  const result = applyDonyayeLinkUpdates(original, manifest({ replacements: [{ fromUrl: oldUrl, link }] }));
  assert.equal(result.links[0].url, goodUrl);
  assert.equal(result.links[0].season, 2);
  assert.equal(result.links[0].episode, 3);
  assert.equal(result.links[1].url, original.links[1].url);
  assert.deepEqual(original, snapshot);
});

test('previously shared five-second download URLs resolve exact verified repairs, never a guessed quality', () => {
  const repair = manifest({ replacements: [{ fromUrl: oldUrl, link }] });
  assert.equal(resolveDonyayeDownloadUrl(oldUrl, repair), goodUrl);
  assert.equal(resolveDonyayeDownloadUrl(oldUrl.replace('1080p', '720p'), repair), oldUrl.replace('1080p', '720p'));
  assert.equal(resolveDonyayeDownloadUrl('https://other.example/movie.mp4', repair), 'https://other.example/movie.mp4');
  assert.equal(resolveDonyayeDownloadUrl(oldUrl, manifest({ checks: [{ url: oldUrl, state: 'missing', checkedAt }] }), Date.parse(checkedAt) + 1), null);
});

test('new verified qualities are idempotent and never overwrite a later catalog refresh', () => {
  const current = { ...item, links: [{ ...link, url: makeUrl('dls9.varzeshha3-uploader.top') }] };
  const updates = manifest({ links: [link] });
  assert.equal(applyDonyayeLinkUpdates(current, updates).links[0].url, current.links[0].url);
  const added = { ...link, url: goodUrl.replace('1080p', '720p'), quality: '720p' };
  const once = applyDonyayeLinkUpdates(current, manifest({ links: [added] }));
  assert.equal(once.links.length, 2);
  assert.deepEqual(applyDonyayeLinkUpdates(once, manifest({ links: [added] })), once);
});

test('unverified, wrong-title, non-provider and different-file substitutions cannot enter downloads', () => {
  for (const bad of [{ ...link, verifiedAt: null }, { ...link, url: goodUrl.replace(id, 'tt0903747') },
    { ...link, url: 'https://evil.example/DonyayeSerial/movie.mkv' }, { ...link, url: goodUrl.replace('1080p', '720p') }]) {
    const result = applyDonyayeLinkUpdates(item, manifest({ replacements: [{ fromUrl: oldUrl, link: bad }] }));
    assert.equal(result.links[0].url, oldUrl);
  }
  assert.notEqual(donyayeLinkKey(goodUrl), donyayeLinkKey(goodUrl.replace('Film.', 'film.')));
});

test('confirmed 404 quarantine is temporary, reversible and cannot affect other providers', () => {
  const missing = manifest({ checks: [{ url: oldUrl, state: 'missing', checkedAt }] });
  const now = Date.parse(checkedAt) + 1000;
  assert.equal(applyDonyayeLinkUpdates(item, missing, now).links.length, 0);
  assert.equal(item.links.length, 1, 'original catalog retains the source');
  assert.equal(applyDonyayeLinkUpdates(item, missing, now + 8 * 86400000).links.length, 1);
  const restored = mergeDonyayeUpdateSets(missing, manifest({ checks: [{ url: oldUrl, state: 'verified', checkedAt: new Date(now).toISOString() }] }));
  assert.equal(applyDonyayeLinkUpdates(item, restored, now + 1).links.length, 1);
  const foreign = { ...item, links: [{ url: 'https://other.example/file.mp4' }] };
  assert.equal(applyDonyayeLinkUpdates(foreign, manifest({ checks: [{ url: foreign.links[0].url, state: 'missing', checkedAt }] }), now).links.length, 1);
});

test('the archive merger cannot undo a verified host with an unverified historical host', () => {
  const source = { ...item, links: [{ ...link, verifiedAt: undefined }] };
  assert.equal(mergeItem(item, source).links[0].url, oldUrl);
  assert.equal(mergeItem(item, { ...source, links: [link] }).links[0].url, goodUrl);
});

test('media validation follows approved redirects, requests 1KB and rejects HTML or private redirects', async () => {
  const calls = [];
  const result = await probeDonyayeMedia(goodUrl, { fetchImpl: async (url, options) => {
    calls.push(url); assert.equal(options.headers.Range, 'bytes=0-1023');
    if (calls.length === 1) return new Response(null, { status: 302, headers: { location: 'https://st012.cartoonet.ir/srv38ta/file.mkv' } });
    return new Response(Buffer.from('1a45dfa3000000000000000000000000', 'hex'), { status: 206 });
  } });
  assert.equal(result.state, 'verified'); assert.equal(calls.length, 2);
  assert.equal((await probeDonyayeMedia(goodUrl, { fetchImpl: async () => new Response('<html>blocked</html>') })).state, 'unverified');
  let requested = 0;
  assert.equal((await probeDonyayeMedia(goodUrl, { fetchImpl: async () => {
    requested++; return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/private' } });
  } })).state, 'unapproved-redirect');
  assert.equal(requested, 1);
});

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'sarvnema-donyaye-refresh-'));
  await mkdir(path.join(root, 'titles'));
  await writeFile(path.join(root, 'titles', `${id}.json`), JSON.stringify(item));
  t.after(async () => { assert.ok(path.resolve(root).startsWith(path.join(path.resolve(tmpdir()), 'sarvnema-donyaye-refresh-'))); await rm(root, { recursive: true, force: true }); });
  return { titleDir: path.join(root, 'titles') };
}

test('refresh keeps working hosts and only replaces proven missing files with verified equivalents', async t => {
  const opts = await fixture(t);
  const source = { sourceUrl: 'https://archive.example/index', items: [{ ...item, links: [link] }] };
  let calls = 0;
  const healthy = await refreshDonyayeLinks(source, { ...opts, probe: async () => { calls++; return { state: 'verified', checkedAt }; } });
  assert.equal(healthy.report.keptHealthy, 1); assert.equal(calls, 1);
  const fixed = await refreshDonyayeLinks(source, { ...opts, probe: async url => ({ state: url === oldUrl ? 'missing' : 'verified', checkedAt }) });
  assert.equal(fixed.report.replaced, 1);
  assert.equal(applyDonyayeLinkUpdates(item, fixed.updates).links[0].url, goodUrl);
});

test('observed failures are confirmed twice; 403/timeouts and exhausted budgets never quarantine', async t => {
  const opts = await fixture(t);
  const source = { sourceUrl: 'https://archive.example/index', items: [] };
  const observedFailures = [{ itemId: id, url: oldUrl }];
  let calls = 0;
  const absent = await refreshDonyayeLinks(source, { ...opts, observedFailures, probe: async () => { calls++; return { state: 'missing', checkedAt }; } });
  assert.equal(calls, 2); assert.equal(absent.report.quarantined, 1);
  for (const state of ['unverified', 'network-unverified']) {
    const untouched = await refreshDonyayeLinks(source, { ...opts, observedFailures, probe: async () => ({ state }) });
    assert.equal(untouched.report.quarantined, 0);
  }
  const limited = await refreshDonyayeLinks(source, { ...opts, observedFailures, limit: 1, probe: async () => ({ state: 'missing' }) });
  assert.equal(limited.report.quarantined, 0); assert.equal(limited.report.budgetExhausted, true);
  const expired = await refreshDonyayeLinks(source, { ...opts, observedFailures, deadline: Date.now() - 1, probe: () => assert.fail("expired verification must not run") });
  assert.equal(expired.report.quarantined, 0); assert.equal(expired.report.budgetExhausted, true);
});

test('new additions need media verification; restricted titles are never probed', async t => {
  const opts = await fixture(t);
  const source = { sourceUrl: 'https://archive.example/index', items: [{ ...item, links: [{ ...link, url: goodUrl.replace('1080p', '720p') }] },
    { ...item, id: 'tt33184638', imdbCode: 'tt33184638', title: 'Paris Has Fallen', links: [link] }] };
  const result = await refreshDonyayeLinks(source, { ...opts, probe: async () => ({ state: 'verified', checkedAt }) });
  assert.equal(result.report.added, 1); assert.equal(result.report.restrictedSkipped, 1); assert.equal(result.report.probes, 1);
});

test('legacy series URLs without IMDb folders can be quarantined and rechecked without losing source ownership', async t => {
  const opts = await fixture(t);
  const legacy = 'https://dls2.aparatchi-dlcenter.top/DonyayeSerial/series/24/Dubbed/S03/24.S03E08.720p.mkv';
  const value = { ...item, links: [{ ...link, url: legacy }] };
  await writeFile(path.join(opts.titleDir, `${id}.json`), JSON.stringify(value));
  const missing = await refreshDonyayeLinks({ items: [] }, { ...opts, observedFailures: [{ itemId: id, url: legacy }],
    probe: async () => ({ state: 'missing', checkedAt }) });
  assert.equal(missing.report.quarantined, 1);
  assert.equal(applyDonyayeLinkUpdates(value, missing.updates).links.length, 0);
  const healthyAt = new Date(Date.parse(checkedAt) + 1000).toISOString();
  const restored = await refreshDonyayeLinks({ items: [] }, { ...opts, initial: missing.updates,
    probe: async () => ({ state: 'verified', checkedAt: healthyAt }) });
  assert.equal(restored.report.restored, 1);
  assert.equal(applyDonyayeLinkUpdates(value, restored.updates).links.length, 1);
});

test('a changed host cannot reuse the first 404 after a healthy or inconclusive confirmation', async t => {
  const options = await fixture(t);
  const source = { ...publisher, items: [{ ...item, links: [link] }] };
  for (const second of ['verified', 'unverified', 'network-unverified']) {
    let probes = 0;
    const checked = await refreshDonyayeLinks(source, { ...options, observedFailures: [{ itemId: id, url: oldUrl }],
      probe: async url => { assert.equal(url, oldUrl); return { state: ++probes === 1 ? 'missing' : second }; } });
    assert.equal(probes, 2);
    assert.equal(checked.report.replaced, 0);
    assert.equal(checked.report.quarantined, 0);
    assert.equal(applyDonyayeLinkUpdates(item, checked.updates).links[0].url, oldUrl);
  }
});

test('explicit failures go first and transport failures only move to freshly published, verified equivalents', async t => {
  const options = await fixture(t);
  const url = makeUrl('dls7.farsi-servicesapi.icu');
  const otherId = 'tt7654321';
  await writeFile(path.join(options.titleDir, otherId + '.json'), JSON.stringify({ ...item, imdbCode: otherId, links: [] }));
  const items = [
    { ...item, imdbCode: otherId, links: [{ ...link, url: url.replace(id, otherId) }] },
    { ...item, links: [{ ...link, url }] },
  ];
  const run = (source, old = 'network-unverified', next = 'verified') => refreshDonyayeLinks({ ...source, items }, {
    ...options, observedFailures: [{ itemId: id, url: oldUrl }], limit: 3,
    probe: async current => ({ state: current === oldUrl ? old : next, checkedAt }),
  });
  const result = await run(publisher);
  assert.deepEqual(result.report.checks.map(row => row.url), [oldUrl, oldUrl, url]);
  assert.equal(result.report.networkReplaced, 1);
  assert.equal(result.report.replaced, 1);
  assert.equal(result.report.quarantined, 0);
  assert.equal(resolveDonyayeDownloadUrl(oldUrl, result.updates), url);
  for (const attempt of [
    await run({ ...publisher, sourceUrl: 'https://archive.example/index' }),
    await run({ ...publisher, scrapedAt: '2020-01-01' }),
    await run({ ...publisher, feedWarning: 'stale cache' }),
    await run(publisher, 'unverified'), await run(publisher, 'network-unverified', 'unverified'),
  ]) assert.equal(resolveDonyayeDownloadUrl(oldUrl, attempt.updates), oldUrl);
});

test('a subsequent publisher move updates both original and previously repaired URLs', async t => {
  const options = await fixture(t);
  const next = makeUrl('dls3.farsi-servicesapi.icu');
  const source = { ...publisher, items: [{ ...item, links: [{ ...link, url: next }] }] };
  const result = await refreshDonyayeLinks(source, {
    ...options, initial: manifest({ replacements: [{ fromUrl: oldUrl, link }] }),
    probe: async current => ({ state: current === next ? 'verified' : 'missing', checkedAt }),
  });
  assert.equal(result.report.replaced, 1);
  assert.equal(applyDonyayeLinkUpdates(item, result.updates).links[0].url, next);
  assert.equal(resolveDonyayeDownloadUrl(oldUrl, result.updates), next);
  assert.equal(resolveDonyayeDownloadUrl(goodUrl, result.updates), next);
  const failed = mergeDonyayeUpdateSets(result.updates, manifest({ checks: [{ url: next, state: 'missing', checkedAt }] }));
  assert.equal(resolveDonyayeDownloadUrl(oldUrl, failed), null);
  const originalRestored = await refreshDonyayeLinks({ ...publisher, items: [item] }, {
    ...options, initial: failed, probe: async current => ({ state: current === oldUrl ? 'verified' : 'missing', checkedAt }),
  });
  assert.equal(applyDonyayeLinkUpdates(item, originalRestored.updates).links[0]?.url, oldUrl);
  assert.equal(resolveDonyayeDownloadUrl(next, originalRestored.updates), oldUrl);
});

test('legacy series host repair requires one matching publisher and catalog owner and never creates a new file', async t => {
  const options = await fixture(t);
  const original = 'https://dls2.aparatchi-dlcenter.top/DonyayeSerial/series/24/Dubbed/S03/24.S03E08.720p.mkv';
  const current = original.replace('dls2.aparatchi-dlcenter.top', 'dls4.farsi-servicesapi.icu');
  const raw = { ...item, type: 'tvSeries', links: [{ ...link, url: original }] };
  const fresh = { ...raw, links: [{ ...link, url: current }] };
  const collision = { ...raw, imdbCode: 'tt7654321' };
  await writeFile(path.join(options.titleDir, id + '.json'), JSON.stringify(raw));
  const run = async (catalogItems, items, source = publisher) => {
    await writeFile(path.join(options.titleDir, '..', 'vod-catalog.json'), JSON.stringify({ items: catalogItems }));
    return refreshDonyayeLinks({ ...source, items }, {
      ...options, probe: async url => ({ state: url === original ? 'network-unverified' : 'verified', checkedAt }),
    });
  };
  const result = await run([raw], [fresh]);
  assert.equal(result.report.legacyReplaced, 1);
  assert.equal(applyDonyayeLinkUpdates(raw, result.updates).links[0].url, current);
  assert.equal(resolveDonyayeDownloadUrl(original, result.updates), current);
  const written = result.updates.items[id].replacements[0];
  for (const invalid of [{ ...written, legacyOwner: undefined }, { ...written, legacyOwner: collision.imdbCode },
    { ...written, link: { ...written.link, sourceUrl: 'https://unknown.invalid' } }]) {
    assert.equal(resolveDonyayeDownloadUrl(original, manifest({ replacements: [invalid] })), original);
  }
  for (const attempt of [
    await run([raw, collision], [fresh]), await run([raw], [fresh, collision]), await run([], [fresh]),
    await run([raw], [fresh], { ...publisher, sourceUrl: 'https://unknown.invalid' }),
    await run([raw], [{ ...fresh, links: [{ ...link, url: current.replace('E08', 'E09') }] }]),
  ]) {
    assert.equal(attempt.report.added, 0);
    assert.equal(resolveDonyayeDownloadUrl(original, attempt.updates), original);
  }
});

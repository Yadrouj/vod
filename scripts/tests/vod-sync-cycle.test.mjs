import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

const exec = promisify(execFile);
const sync = path.resolve("scripts/sync-vod-catalog.mjs");

async function fixture(t, children = {}) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "sarvnema-video-sync-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const data = path.join(cwd, "public", "data");
  const work = path.join(cwd, "work");
  await mkdir(data, { recursive: true });
  await mkdir(path.join(cwd, "scripts"));

  // Fake the child CLIs in an empty checkout. No provider or live data is read.
  const scripts = {
    "scrape-vod-archive": "save(b, snapshot)",
    "refresh-donyaye-links": "",
    "merge-vod-source-stream": "save(c, snapshot); save(d, {added:0, updated:0, addedIds:[]})",
    "scrape-donyaye-series-feed": "save(a, { items: [], feedFallback: !!process.env.TEST_FALLBACK, feedWarning: process.env.TEST_FALLBACK })",
    "expand-series-episode-links": "save(b, snapshot); save(c, {changedItems:0})",
    "scrape-moviesho-source": "save(b, {items:[]}); save(c, {})",
    "scrape-curated-vod-sources": "save(process.env.CURATED_VOD_OUTPUT, {items:[]}); save(process.env.CURATED_VOD_REPORT, {})",
    "enrich-vod-imdb": "save(b, snapshot)",
    "build-vod-title-files": "assert.equal(load(d).revision, 1); save(c, {}); save(d, {revision:2})",
    "build-vod-index": "assert.equal(load(path.join(path.dirname(b), 'vod-identities.json')).revision, 2); save(b, {}); save(c, {}); save(d, {})",
    "build-vod-people-index": "save(b, {})",
    "build-vod-top-people": "save(b, {})",
    ...children,
  };
  for (const [name, script] of Object.entries(scripts)) {
    await writeFile(path.join(cwd, "scripts", `${name}.mjs`), `
      import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
      import path from "node:path";
      import assert from "node:assert/strict";
      const [a,b,c,d] = process.argv.slice(2);
      const snapshot = {totalTitles:120, totalLinks:1000};
      const load = file => JSON.parse(readFileSync(file, "utf8"));
      const save = (file, data) => writeFileSync(file, JSON.stringify(data));
      ${script}
    `);
  }
  const status = path.join(data, "vod-sync-status.json");
  const identities = path.join(data, "vod-identities.json");
  await writeFile(identities, JSON.stringify({ revision: 1 }));
  await writeFile(status, JSON.stringify({ error: "old", metadataEnrichedAt: new Date().toISOString() }));
  // A full fixture cycle launches over a dozen child Node processes.
  const run = overrides => exec(process.execPath, [sync], { cwd, timeout: 120000, env: {
    ...process.env, VOD_DATA_DIR: data, VOD_SYNC_WORK_DIR: work, VOD_SYNC_DRY_RUN: "0", VOD_SYNC_FORCE: "0",
    VOD_SYNC_SKIP_API: "1", ALLOW_LARGE_ARCHIVE_SHRINK: "0", CURATED_VOD_CATALOG: "", ...overrides,
  } });
  return { run, status, identities, work, data, catalog: path.join(data, "vod-catalog.json") };
}

test("video checks report fallback and recovery, and a dry run cannot advance live indexes", async t => {
  const { run, status, identities, work, data } = await fixture(t);
  await assert.rejects(run({ TEST_FALLBACK: "feed offline" }), { code: 1 });
  const partial = JSON.parse(await readFile(status, "utf8"));
  assert.equal(partial.state, "partial");
  assert.equal(partial.seriesFeed.warning, "feed offline");
  await run({});
  const recovered = await readFile(status, "utf8");
  assert.equal(JSON.parse(recovered).state, "completed");
  assert.equal(JSON.parse(recovered).seriesFeed.warning, null);
  assert.equal(JSON.parse(recovered).error, null);
  await run({ VOD_SYNC_DRY_RUN: "1", VOD_SYNC_FORCE: "1" });
  assert.equal(await readFile(status, "utf8"), recovered);
  assert.equal(JSON.parse(await readFile(identities, "utf8")).revision, 1);
  assert.equal(JSON.parse(await readFile(path.join(work, "dry-run-status.json"), "utf8")).dryRun, true);
  await assert.rejects(readFile(path.join(data, "vod-old-iranian.json")), { code: "ENOENT" });
});

test("offline and shrunken archives preserve coverage while independent sources publish against a staged copy", async t => {
  const merge = `
    assert.ok(a.startsWith(process.env.VOD_SYNC_WORK_DIR));
    assert.ok(c.startsWith(process.env.VOD_SYNC_WORK_DIR));
    const base = load(a);
    assert.equal(base.existing, "original");
    const incoming = load(b).items[0];
    assert.ok(["moviesho", "curated"].includes(incoming));
    save(c, {...base, [incoming]: true});
    save(d, {updated:1, totalTitles:base.totalTitles, totalLinks:base.totalLinks});
  `;
  const { run, status, catalog, work } = await fixture(t, {
    "scrape-vod-archive": "save(b, snapshot); if (process.env.TEST_OFFLINE) process.exit(1)",
    "refresh-donyaye-links": "throw Error('Rejected archive was used')",
    "scrape-donyaye-series-feed": "save(a, { items:['stale'], feedFallback:true, feedWarning:'feed offline' })",
    "expand-series-episode-links": "throw Error('No live DonyayeSerial input')",
    "scrape-moviesho-source": `
      assert.equal(load(a).existing, "original");
      save(b,{items:["moviesho"]}); save(c,{checked:true});
      if (process.env.TEST_MOVIESHO_OFFLINE) process.exit(1);
    `,
    "scrape-curated-vod-sources": `
      const working = load(process.env.CURATED_VOD_CATALOG);
      assert.equal(!!working.moviesho,!process.env.TEST_MOVIESHO_OFFLINE);
      save(process.env.CURATED_VOD_OUTPUT,{items:["curated"]});
      save(process.env.CURATED_VOD_REPORT,{checked:true});
    `,
    "refresh-alternative-sources": "",
    "merge-vod-source-stream": merge,
    "merge-curated-vod-source": merge,
    "build-vod-title-files": "mkdirSync(b); save(c,{});save(d,{revision:2})",
  });
  const previous = { sourceTitles: 1000, sourceLinks: 5000, metadataEnrichedAt: new Date().toISOString() };
  const baseline = { totalTitles: 2400, totalLinks: 17000, existing: "original" };
  await writeFile(catalog, JSON.stringify(baseline));
  await writeFile(status, JSON.stringify(previous));
  await assert.rejects(run({ VOD_SYNC_DRY_RUN: "1", TEST_OFFLINE: "1" }), { code: 1 });
  const dry = JSON.parse(await readFile(path.join(work, "dry-run-status.json"), "utf8"));
  assert.equal(dry.state, "partial");
  assert.match(dry.sourceWarning, /DonyayeSerial.*exit 1/);
  assert.equal(dry.changes.updated, 2);
  assert.equal(dry.moviesho.checked, true);
  assert.equal(dry.curated.checked, true);
  assert.deepEqual(JSON.parse(await readFile(catalog, "utf8")), baseline);
  assert.deepEqual(JSON.parse(await readFile(status, "utf8")), previous);

  await assert.rejects(run({ TEST_MOVIESHO_OFFLINE: "1" }), { code: 1 });
  const result = JSON.parse(await readFile(status, "utf8"));
  assert.equal(result.state, "partial");
  assert.match(result.sourceWarning, /coverage is unsafe/);
  assert.match(result.moviesho.warning, /Moviesho/);
  assert.equal(result.seriesFeed.warning, "feed offline");
  assert.equal(result.sourceTitles, previous.sourceTitles);
  assert.equal(result.sourceLinks, previous.sourceLinks);
  assert.equal(result.changes.updated, 1);
  assert.ok(result.publishedAt);
  assert.deepEqual(JSON.parse(await readFile(catalog, "utf8")), { ...baseline, curated: true });
});

test("failed archive without a baseline and unsuccessful merges cannot publish", async t => {
  const { run, status, catalog } = await fixture(t, {
    "scrape-vod-archive": "process.exit(1)",
    "scrape-moviesho-source": "save(b,{items:['sample']}); save(c,{})",
    "merge-vod-source-stream": "process.exit(1)",
  });
  await assert.rejects(run({}), { code: 1 });
  assert.equal(JSON.parse(await readFile(status, "utf8")).state, "failed");
  await assert.rejects(readFile(catalog), { code: "ENOENT" });
  const baseline = JSON.stringify({totalTitles:2400,totalLinks:17000,existing:"original"});
  await writeFile(catalog, baseline);
  await assert.rejects(run({}), { code: 1 });
  const result = JSON.parse(await readFile(status, "utf8"));
  assert.equal(result.state, "failed");
  assert.match(result.error, /Merge only newly matched Moviesho titles/);
  assert.equal(await readFile(catalog, "utf8"), baseline);
});

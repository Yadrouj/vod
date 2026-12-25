import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

const exec = promisify(execFile);
const sync = path.resolve("scripts/sync-vod-catalog.mjs");

test("video checks report fallback and recovery, and a dry run cannot advance live indexes", async t => {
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
  };
  for (const [name, script] of Object.entries(scripts)) {
    await writeFile(path.join(cwd, "scripts", `${name}.mjs`), `
      import { writeFileSync, readFileSync } from "node:fs";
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
  const run = overrides => exec(process.execPath, [sync], { cwd, timeout: 30000, env: {
    ...process.env, VOD_DATA_DIR: data, VOD_SYNC_WORK_DIR: work, VOD_SYNC_DRY_RUN: "0", VOD_SYNC_FORCE: "0", ...overrides,
  } });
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

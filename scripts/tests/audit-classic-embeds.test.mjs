import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { inspectMetadata, summarize } from "../audit-classic-embeds.mjs";

const first = "example0001", second = "example0002";
async function temporaryCache(t) {
  const dir = await mkdtemp(path.join(tmpdir(), "sarvnema-embed-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("the classic audit deduplicates IDs, reuses cached metadata and respects blocked DNS", async t => {
  const cacheDir = await temporaryCache(t);
  const calls = [];
  const probe = async id => { calls.push(id); return { state: "metadata-visible", title: "Test" }; };
  const initial = await inspectMetadata([first, first, "bad", "https://example.invalid/"], { cacheDir, network: "public-dns", probe });
  assert.equal(initial.checks.size, 1);
  assert.equal(initial.cached, 0);
  const cached = await inspectMetadata([first, second], { cacheDir, network: "non-public-dns", probe });
  assert.equal(cached.cached, 1);
  assert.equal(cached.stopped, "non-public-dns");
  assert.equal(cached.checks.get(first).title, "Test");
  assert.ok(!cached.checks.has(second));
  assert.deepEqual(calls, [first]);
});

test("metadata rate limits stop pending requests and leave outstanding IDs unchecked", async t => {
  const cacheDir = await temporaryCache(t);
  const result = await inspectMetadata([first, second], { cacheDir, network: "public-dns",
    probe: async () => ({ state: "metadata-unverified", status: 429 }) });
  assert.equal(result.stopped, "rate-limited");
  assert.equal(result.checks.size, 1);
  assert.ok(!result.checks.has(second));
});

test("count each film once and keep metadata, missing references and reviewed alternatives distinct", () => {
  const checks = new Map([[first, { state: "metadata-visible" }], [second, { state: "metadata-unverified", status: 404 }]]);
  const { summary, films, sharedReferences } = summarize([
    { id: "a", videoIds: [first, second] }, { id: "b", videoIds: [first], alternative: "publisher" },
    { id: "c", videoIds: [second] }, { id: "d", videoIds: [] }, { id: "e", videoIds: [second, "example0003"] },
  ], checks);
  assert.equal(summary.uniqueVideoIds, 3);
  assert.deepEqual(sharedReferences.map(row => row.filmIds), [["a", "b"], ["a", "c", "e"]]);
  assert.deepEqual(summary.responses, { "metadata-visible": 1, "http-404": 1 });
  assert.equal(summary.checked, 2);
  assert.equal(summary.visibleVideoIds, 1);
  assert.equal(summary.withoutAlternative, 4);
  assert.deepEqual(summary.withoutAlternativeByTitle, {
    "metadata-visible": 1, "metadata-unverified": 1, "no-reference": 1, unchecked: 1,
  });
  assert.deepEqual(films.map(row => row.status), [
    "metadata-visible", "metadata-visible", "metadata-unverified", "no-reference", "unchecked",
  ]);
});

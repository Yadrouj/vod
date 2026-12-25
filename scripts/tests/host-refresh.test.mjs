import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

const exec = promisify(execFile);

async function fixture(t) {
  const cwd = await mkdtemp(path.join(tmpdir(), "sarvnema-host-refresh-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const file = name => path.join(cwd, name);
  await mkdir(file("public/data"), { recursive: true });
  await mkdir(file("data"));
  await writeFile(file("offline.mjs"), "globalThis.fetch = async () => new Response('<html>Empty page</html>');");
  const deadline = Date.now() + 60000;
  const run = (script, args, env = {}) => exec(process.execPath, [
    "--import", "./offline.mjs", path.resolve("scripts", script + ".mjs"), ...args,
  ], { cwd, timeout: 10000, env: {
    ...process.env, MAINTENANCE_DEADLINE: String(deadline),
    ROZMUSIC_OUTPUT: "", ROZMUSIC_STATUS_FILE: "", ROZMUSIC_CACHE_DIR: "",
    MELOOBIT_STATE_DIR: "", MELOOBIT_STATUS_FILE: "", MUSIC_SOURCE_CACHE_DIR: "", ...env,
  } });
  return { file, run, deadline };
}

test("a scheduled rebuild with missing provider caches keeps existing tracks and artist profiles", async t => {
  const { file, run } = await fixture(t);
  const index = file("public/data/music-index.json");
  const ref = { slug: "first-artist", name: "First Artist" };
  const track = {
    id: "provider-1", title: "First Song", kind: "track", artists: [ref],
    category: "pop", sources: [{ url: "https://example.test/1.mp3" }],
  };
  const profile = { ...ref, aliases: ["One"], bio: "Profile", profileImageUrl: "/image.jpg", trackIds: ["stale"] };
  await writeFile(index, JSON.stringify({ tracks: [track], artists: [profile] }));
  await run("scrape-rozmusic", ["--rebuild-only"]);
  const result = JSON.parse(await readFile(index, "utf8"));
  assert.equal(result.tracks[0].id, track.id);
  assert.deepEqual(result.tracks[0].sources, track.sources);
  assert.equal(result.artists[0].bio, profile.bio);
  assert.equal(result.artists[0].profileImageUrl, profile.profileImageUrl);
  assert.deepEqual(result.artists[0].aliases, profile.aliases);
  assert.deepEqual(result.artists[0].trackIds, [track.id]);
});

test("a scheduled music rebuild refuses an absent or malformed archive", async t => {
  const { file, run } = await fixture(t);
  const index = file("public/data/music-index.json");
  await assert.rejects(run("scrape-rozmusic", ["--rebuild-only"]), /ENOENT/);
  for (const invalid of ["{", '{"tracks":null}']) {
    await writeFile(index, invalid);
    await assert.rejects(run("scrape-rozmusic", ["--rebuild-only"]), { code: 1 });
    assert.equal(await readFile(index, "utf8"), invalid);
  }
});

test("a host F2MY worker can publish status without accessing container slots, and rejects empty listings", async t => {
  const { file, run, deadline } = await fixture(t);
  await writeFile(file("data/f2my-scrape-status"), "unavailable");
  const status = async () => JSON.parse(await readFile(file("data/f2my-scrape-status.json"), "utf8"));
  await run("scrape-f2my-catalog", ["--enrich-only", "--no-build"]);
  assert.equal((await status()).scheduledUntil, deadline);
  assert.equal((await status()).state, "completed");
  await assert.rejects(run("scrape-f2my-catalog", ["--no-merge", "--no-build"]), /No F2MY listings/);
  assert.equal((await status()).state, "failed");
  assert.equal(await readFile(file("data/f2my-scrape-status"), "utf8"), "unavailable");
});

test("an expired Meloobit run releases its lock and leaves publication for the retry", async t => {
  const { file, run } = await fixture(t);
  const error = await run("refresh-meloobit", [], { MAINTENANCE_DEADLINE: "1" }).catch(error => error);
  assert.equal(error.code, 1);
  assert.equal(error.stderr, "");
  assert.equal(JSON.parse(await readFile(file("data/meloobit-status.json"), "utf8")).state, "partial");
  await assert.rejects(readFile(file("data/daily-music-refresh.lock")), { code: "ENOENT" });
});

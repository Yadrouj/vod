import test from "node:test";
import assert from "node:assert/strict";
import { reviewClassicMusic } from "../classic-music-health.mjs";

function track(file, metadata = {}) {
  return { sources: [{ url: "https://dl.music-irani.com/" + file, provider: "musics-mehr", ...metadata }] };
}
const wait = async () => {};

test("a listing cannot revive a missing recording until its media headers return", async () => {
  const old = [track("a.mp3", { available: false, checkedAt: "old" })];
  for (const status of ["timeout", "HTTP-403", "HTTP-405", "redirect", "non-media"]) {
    const sample = [track("a.mp3")];
    const result = await reviewClassicMusic(sample, old, { inspect: async () => status, wait });
    assert.deepEqual(sample, old);
    assert.equal(result.inconclusive, 1);
  }
  const sample = [track("a.mp3")];
  await reviewClassicMusic(sample, old, { inspect: async () => "media-headers", wait });
  assert.equal(sample[0].sources[0].available, true);
  assert.notEqual(sample[0].sources[0].checkedAt, "old");
});

test("missing requires a second definitive result for that exact file", async () => {
  const rows = [track("a.mp3"), track("b.mp3"), track("c.mp3")];
  const answers = ["HTTP-404","HTTP-410","HTTP-404","timeout","HTTP-404","media-headers"];
  const stats = await reviewClassicMusic(rows, [track("b.mp3", { available: true })],
    { inspect: async () => answers.shift(), wait });
  assert.deepEqual(stats, { checked: 3, confirmed: 1, missing: 1, inconclusive: 1, skipped: 0 });
  assert.deepEqual(rows.map(t => t.sources[0].available), [false, true, true]);
});

test("only approved media aliases are checked and throttling or a deadline stops the queue", async () => {
  const rows = [track("a.mp3"), track("other.mp3"), track("index.html"), track("f.mp3", {provider:"aftabmusic"}),
    track("ext.mp3", {url:"https://untrusted.example.org/path.mp3"})];
  const inspected = [];
  const inspect = async url => { inspected.push(url.href); return "HTTP-429"; };
  assert.equal((await reviewClassicMusic(rows, [], {inspect, wait})).skipped, 4);
  assert.equal((await reviewClassicMusic(rows, [], {inspect, wait, deadline: 0})).skipped, 5);
  assert.deepEqual(inspected, [rows[0].sources[0].url]);
});

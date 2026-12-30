import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { GET } from "../../app/player-codecs/[version]/[file]/route";
import { createMovieReader, movieLength, needsAacPlayback, observeAudioProgress, playerCodecVersion, readMovieRange } from "../../lib/audio-compatibility";

test("audio recovery requires both sustained wall time and playback progress without any more decoded packets", () => {
  const audio = observeAudioProgress();
  const sample = { currentTime: 60, duration: 3600, volume: 1, muted: false, readyState: 4, webkitAudioDecodedByteCount: 9000 };
  assert.equal(audio.stalled(sample, 0), false);
  assert.equal(audio.stalled({ ...sample, currentTime: 73 }, 8000), false);
  assert.equal(audio.stalled({ ...sample, currentTime: 74 }, 11000), true);
  audio.reset();
  assert.equal(audio.stalled({ ...sample, currentTime: 825 }, 12000), false);
  assert.equal(audio.stalled({ ...sample, currentTime: 830 }, 23000), false);
  assert.equal(audio.stalled({ ...sample, currentTime: 841, webkitAudioDecodedByteCount: 9100 }, 34000), false);
});

test("mute, zero volume, buffering, unavailable counters and credits cannot accumulate a false audio stall", () => {
  const sample = { currentTime: 10, duration: 200, volume: 1, muted: false, readyState: 4, webkitAudioDecodedByteCount: 4000 };
  for (const change of [{ muted: true }, { volume: 0 }, { readyState: 2 }, { webkitAudioDecodedByteCount: undefined },
    { webkitAudioDecodedByteCount: 0 }, { duration: 23 }]) {
    const audio = observeAudioProgress();
    assert.equal(audio.stalled(sample, 0), false);
    assert.equal(audio.stalled({ ...sample, currentTime: 22, ...change }, 12000), false);
    assert.equal(audio.stalled({ ...sample, currentTime: 23 }, 13000), false);
  }
});

const root = "https://dl5.sermoviedown.pw/Series/2026/Harry.Potter/S1/";
const hd = root + "1080HD/Harry.Potter.S01E01.1080p.AMZN.WEB-DL.DDP5.1.H.264.Sermovie.mkv";
const small = root + "720x265/Harry.Potter.and.the.Philosophers.Stone.S01E01.720p.HEVC.x265-MeGusta.Sermovie.mkv";

test("AAC conversion is limited to known publisher streams including the unlabeled 720p tracks", () => {
  for (const file of [hd, small]) {
    assert.ok(needsAacPlayback(file));
    assert.ok(needsAacPlayback(file.replace("S01E01", "S01E02")));
  }
  for (const file of [
    undefined, "", hd.replace("https:", "http:"), hd.replace(".pw/", ".pw.example/"),
    hd.replace("dl5.", "user@dl5."), hd.replace(".pw/", ".pw:8443/"),
    hd.replace("DDP5.1", "AAC"), hd.replace("1080HD", "other"), hd + "?token=x",
    small.replace("S01E01", "S01E88"), hd.replace(".mkv", ".mp4"),
  ]) assert.equal(needsAacPlayback(file), false, file);
});

test("length and bounded range reads omit credentials and preserve cancellation", async t => {
  const { signal } = new AbortController();
  const calls: RequestInit[] = [];
  const length = 4_100_000_000;
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.equal(url, hd);
    calls.push(options);
    if (options.method === "HEAD") return new Response(null, { headers: { "Content-Length": String(length) } });
    return new Response(new Uint8Array([1, 2, 3]), { status: 206, headers: {
      "Content-Length": "3", "Content-Range": `bytes ${length - 3}-${length - 1}/${length}`,
    } });
  });
  assert.equal(await movieLength(hd, signal), length);
  const bytes = await readMovieRange(hd, length, length - 3, 131072, signal);
  assert.deepEqual(new Uint8Array(bytes), new Uint8Array([1, 2, 3]));
  assert.equal(new Headers(calls[1].headers).get("Range"), `bytes=${length - 3}-${length - 1}`);
  for (const options of calls) {
    assert.equal(options.credentials, "omit");
    assert.equal(options.referrerPolicy, "no-referrer");
    assert.equal(options.redirect, "error");
    assert.equal(options.signal, signal);
  }
  for (const [offset, size] of [[0, 0], [length, 22], [length + 1, 4]]) {
    assert.equal((await readMovieRange(hd, length, offset, size, signal)).byteLength, 0);
  }
  for (const [offset, size] of [[-1, 4], [0, -1], [0.1, 4], [0, NaN], [0, 8 * 1024 * 1024 + 1]]) {
    await assert.rejects(readMovieRange(hd, length, offset, size, signal), /Invalid media range/);
  }
  assert.equal(calls.length, 2);
});

test("bad HEAD responses and hosts ignoring or truncating ranges fail without accepting the full file", async t => {
  const { signal } = new AbortController();
  let response: Response;
  t.mock.method(globalThis, "fetch", async () => response);
  for (const [status, length] of [[403, 32000], [200, 100], [200, Infinity], [200, 2 ** 55]]) {
    response = new Response(null, { status, headers: { "Content-Length": String(length) } });
    await assert.rejects(movieLength(hd, signal), /Missing media length/);
  }
  for (const [status, length, range] of [
    [200, 4000, ""], [206, 4, "bytes 0-3/4000"], [206, 3, "bytes 1-4/4000"],
  ] as const) {
    let cancelled = false;
    const stream = new ReadableStream({ cancel: () => { cancelled = true; } });
    response = new Response(stream, { status, headers: { "Content-Length": String(length), "Content-Range": range } });
    await assert.rejects(readMovieRange(hd, 4000, 1, 4, signal), /Unexpected media range/);
    assert.ok(cancelled);
  }
  response = new Response(new Uint8Array(2), { status: 206, headers: { "Content-Length": "4" } });
  await assert.rejects(readMovieRange(hd, 4000, 1, 4, signal), /Short media range/);
  // The publisher can expose Content-Length without exposing Content-Range.
  response = new Response(new Uint8Array(4), { status: 206, headers: { "Content-Length": "4" } });
  assert.equal((await readMovieRange(hd, 4000, 1, 4, signal)).byteLength, 4);
});

test("only the versioned player worker and WASM binaries can be served, leaving compression to Next", async () => {
  const asset = (file: string, encoding = "identity", version = playerCodecVersion) =>
    GET(new Request("http://localhost/player-codecs/" + version + "/" + file, { headers: { "Accept-Encoding": encoding } }),
      { params: Promise.resolve({ file, version }) });
  for (const file of ["worker.d.ts", "package.json", "../package.json", "index.js", "libav.wasm.gz"]) {
    assert.equal((await asset(file)).status, 404);
  }
  assert.equal((await asset("worker.js", "identity", "old")).status, 404);
  for (const file of ["worker.js", "libav.wasm", "libav-jspi.wasm"]) {
    const original = await readFile("node_modules/libav-wasm/build/" + file);
    const raw = await asset(file, "br, gzip;q=0");
    assert.equal(raw.status, 200);
    assert.equal(raw.headers.get("Content-Encoding"), null);
    assert.equal(raw.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(raw.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
    assert.match(raw.headers.get("Content-Type") ?? "", file.endsWith(".wasm") ? /^application\/wasm/ : /^text\/javascript/);
    assert.deepEqual(Buffer.from(await raw.arrayBuffer()), original);
    const negotiated = await asset(file, "br, gzip, deflate");
    assert.equal(negotiated.headers.get("Content-Encoding"), null);
    assert.deepEqual(Buffer.from(await negotiated.arrayBuffer()), original);
  }
});

test("overlapping demux packets reuse fixed ranges even after a worker transfer", async t => {
  const block = 256 * 1024;
  const data = Uint8Array.from({ length: 3 * block + 300 }, (_, index) => index % 211);
  const controller = new AbortController();
  const calls: number[] = [];
  t.mock.method(globalThis, "fetch", async (_: string, init: RequestInit) => {
    const [, from, to] = new Headers(init.headers).get("range")!.match(/^bytes=(\d+)-(\d+)$/)!;
    calls.push(+from);
    const bytes = data.slice(+from, +to + 1);
    return new Response(bytes, { status: 206, headers: { "Content-Length": String(bytes.byteLength) } });
  });
  const read = createMovieReader(hd, data.length, controller.signal);
  const first = await read(0, 128 * 1024);
  assert.equal(calls.length, 1);
  structuredClone(first, { transfer: [first] });
  for (const [offset, size] of [[7759, block], [block + 20, 130000], [2 * block - 35, 600000]]) {
    assert.deepEqual(new Uint8Array(await read(offset, size)), data.slice(offset, offset + size));
  }
  assert.deepEqual(calls, [0, block, 2 * block, 3 * block]);
  controller.abort();
  await assert.rejects(read(0, 200), { name: "AbortError" });
  assert.equal(calls.length, 4);
});

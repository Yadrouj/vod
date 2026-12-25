import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { readTorrentDirectory, validateDirectoryFile } from "../../lib/torrent-directory";

const base = "https://mirror.example.org/files/";
const signal = new AbortController().signal;
const html = (body: string) => new Response(body, { headers: { "Content-Type": "text/html; charset=UTF-8" } });

function browser(t: TestContext, fetcher: typeof fetch) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { fetch: fetcher } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
}

test("the server cannot fetch arbitrary directory URLs", async () => {
  await assert.rejects(readTorrentDirectory(base, signal));
});

test("a browser reads only the listing, preserving real filenames and deduplicating links", async t => {
  let requests = 0;
  browser(t, async (url, options) => {
    requests++;
    assert.equal(url, base);
    assert.equal(options?.mode, "cors");
    assert.equal(options?.credentials, "omit");
    assert.equal(options?.referrerPolicy, "no-referrer");
    assert.equal(options?.redirect, "error");
    assert.equal(options?.cache, "no-store");
    return html(`
      <a href="Test%20File.torrent">spoof</a><a href="./Test%20File.torrent">duplicate</a>
      <A class="x" HREF='/files/آزمون.torrent'>other</A>
      <a href="https://mirror.example.org/files/Debian&amp;BSD.torrent">download</a>
      <a href=report.TORRENT>example</a><a data-href="fake.torrent">skip</a>
      <script>fetch('/other'); '<a href="fake.torrent">';</script>
      <img src="https://example.org/pixel"><!-- <a href="fake.torrent"> -->
      <a title=' href="fake.torrent"' href="sub/">sub</a>
    `);
  });
  const entries = await readTorrentDirectory(base.slice(0, -1), signal);
  assert.equal(requests, 1);
  assert.deepEqual(entries.map(t => t.title), ["Test File.torrent", "آزمون.torrent", "Debian&BSD.torrent", "report.TORRENT"]);
  assert.deepEqual(entries[0], {
    id: "dir-" + base + "Test%20File.torrent", title: "Test File.torrent", type: "data",
    downloadUrl: base + "Test%20File.torrent", license: "Directory", sourceUrl: base,
    licenseUrl: base, year: null, size: null,
  });
  for (const entry of entries) assert.equal(validateDirectoryFile(entry.downloadUrl), true);
});

test("reject unsafe directories and saved file URLs before requesting anything", async t => {
  let requests = 0;
  browser(t, async () => { requests++; return html(""); });
  for (const invalid of [
    "http://example.org/", "https://127.0.0.1/", "https://127.1/", "https://2130706433/",
    "https://[::1]/", "https://0x7f000001/", "https://192.168.0.1/", "https://8.8.8.8/",
    "https://localhost/", "https://host.local/", "https://intranet/", "https://l.example.internal/",
    "https://localhost./", "https://user:pass@example.org/", "https://@example.org/",
    "https://example.org:443/", "https://example.org:8080/", "https://127.0.0.1.nip.io/",
    base + "?", base + "#", base + "?query", base + "../", base + "%2e%2e/", base + "%252e%252e/",
    base + "a%2fb/", base + "file.torrent", base + "file%2etorrent", base + "a%0d%0a/",
  ]) {
    await assert.rejects(readTorrentDirectory(invalid, signal), invalid);
    if (invalid === base + "file.torrent") continue;
    assert.equal(validateDirectoryFile(invalid), false, invalid);
  }
  assert.equal(requests, 0);
  assert.equal(validateDirectoryFile(base + "file.torrent"), true);
  for (const file of ["a.torrent#x", "a.torrent?", "a.torrent/", "a.torrent.exe", "a b.torrent",
    "../file.torrent", "%2E%2E/test.torrent", "foo%2Fbar.torrent", ".torrent", "bad%FF.torrent"]) {
    assert.equal(validateDirectoryFile(base + file), false, file);
  }
});

test("only direct children of the same folder qualify, never paths resolved from parent links", async t => {
  const paths = ["../files/f.torrent", "//cdn.example.org/f.torrent", "https://other.example.org/files/f.torrent",
    "/other/f.torrent", "./sub/f.torrent", "http://mirror.example.org/files/f.torrent",
    "https://mirror.example.org:443/files/f.torrent", "https://@mirror.example.org/files/f.torrent",
    "sub/../f.torrent", "..&#47;files/f.torrent", "/files/%2e%2e/files/f.torrent",
    "%252e%252e%252ff.torrent", "%2ff.torrent", "data:bad.torrent", "javascript:f.torrent",
    "a?t=f.torrent", "b#file.torrent", "f.torrent?x", "audio_album.torrent", "tt33184638.torrent"];
  browser(t, async () => html(paths.map(url => `<a href="${url}">item</a>`).join("")));
  assert.deepEqual(await readTorrentDirectory(base, signal), []);
});

test("text indexes are bounded and never downloaded recursively", async t => {
  const text = Array.from({ length: 1010 }, (_, i) => "entry-" + i + ".torrent").join("\r\n");
  browser(t, async () => new Response(text));
  assert.equal((await readTorrentDirectory(base, signal)).length, 1000);
});

test("reject failed, binary, and oversized responses including streamed data", async t => {
  const responses = [
    new Response("", { status: 404 }), new Response("", { status: 302 }),
    new Response("", { headers: { "Content-Type": "application/x-bittorrent" } }),
    new Response("", { headers: { "Content-Length": "9999999" } }),
    new Response("x".repeat(800_000)),
  ];
  browser(t, async () => responses.shift()!);
  while (responses.length) await assert.rejects(readTorrentDirectory(base, signal));
});

test("the caller can cancel an ongoing request or prevent starting it", async t => {
  let requests = 0;
  browser(t, async (_, options) => {
    requests++;
    return new Promise<Response>((_, reject) => {
      options!.signal!.addEventListener("abort", () => reject(options!.signal!.reason), { once: true });
    });
  });
  const controller = new AbortController();
  const read = readTorrentDirectory(base, controller.signal);
  controller.abort();
  await assert.rejects(read, { name: "AbortError" });
  await assert.rejects(readTorrentDirectory(base, controller.signal), { name: "AbortError" });
  assert.equal(requests, 1);
});

test("aborting a stalled listing cancels its stream", async t => {
  let cancelled = false;
  const controller = new AbortController();
  browser(t, async () => new Response(new ReadableStream({
    pull() { setTimeout(() => controller.abort(), 5); },
    cancel() { cancelled = true; },
  }), { headers: { "Content-Type": "text/html" } }));
  await assert.rejects(readTorrentDirectory(base, controller.signal), { name: "AbortError" });
  assert.ok(cancelled);
});

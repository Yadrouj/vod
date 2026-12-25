import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../../app/api/torrents/download/route";
import { downloadArchiveTorrent, isTorrentMetadata, TorrentTooLarge } from "../../lib/torrent-download";

const id = "Sample_Collection-2";
const name = id + "_archive.torrent";
const downloadUrl = "https://archive.org/download/" + id + "/" + name;
const path = "/14/items/" + id + "/" + name;
const cdn = "https://ia800001.us.archive.org" + path;
const file = { id, downloadUrl, size: null };
const max = 4 * 1024 * 1024;
const signal = new AbortController().signal;
const pieces = "20:" + "x".repeat(20);
const single = "d4:infod6:lengthi4e4:name8:test.txt12:piece lengthi16384e6:pieces" + pieces + "ee";
const multi = "d4:infod5:filesld6:lengthi4e4:pathl8:test.txteee4:name4:test12:piece lengthi16384e6:pieces" + pieces + "ee";
const listing = {
  metadata: { identifier: id, mediatype: "texts", title: "Test Collection", licenseurl: "https://creativecommons.org/publicdomain/zero/1.0/" },
  files: [{ name, source: "metadata", format: "Archive BitTorrent", size: String(multi.length) }],
};
const request = (query = "item=" + id, ip = "192.0.2.3") =>
  new Request("https://example.test/api/torrents/download?" + query, { headers: { "x-real-ip": ip } });
const binary = (body = multi) => new Response(body, { headers: { "content-type": "application/x-bittorrent" } });

test("only complete, bounded bencoded torrent dictionaries are accepted", () => {
  for (const data of [single, multi]) assert.equal(isTorrentMetadata(Buffer.from(data)), true);
  for (const data of [
    "<html>error</html>", "d4:infodee", "d4:infoi100ee", single.slice(0, -1), single + "garbage",
    single.replace("i4e", "i04e"), single.replace("i4e", "i-4e"), single.replace("i16384e", "i0e"),
    single.replace(pieces, "1:x"), single.replace("8:test.txt", "99999999999999999:test.txt"),
    single.replace("d4:info", "d4:info1:a4:info"), multi.replace("l8:test.txte", "le"),
    "d4:info" + "l".repeat(200) + "e".repeat(201), "d4:infol" + "i1e".repeat(90000) + "ee",
  ]) assert.equal(isTorrentMetadata(Buffer.from(data)), false, data.slice(0, 60));
});

test("eligible metadata is rechecked and only the matching torrent is delivered as an attachment", async t => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL, options: RequestInit) => {
    const url = String(input);
    calls.push(url);
    assert.ok(options.signal);
    if (url === "https://archive.org/metadata/" + id) return Response.json(listing);
    assert.equal(options.redirect, "manual");
    assert.equal(options.credentials, "omit");
    assert.equal(options.referrerPolicy, "no-referrer");
    if (url === downloadUrl) return Response.redirect(cdn);
    if (url === cdn) return binary();
    throw Error("Unexpected URL");
  });
  const result = await GET(request());
  assert.equal(result.status, 200);
  assert.deepEqual(calls, ["https://archive.org/metadata/" + id, downloadUrl, cdn]);
  assert.equal(result.headers.get("content-type"), "application/x-bittorrent");
  assert.equal(result.headers.get("content-disposition"), `attachment; filename="${name}"`);
  assert.equal(result.headers.get("content-length"), String(multi.length));
  assert.match(result.headers.get("cache-control") ?? "", /no-store/);
  assert.equal(result.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await result.text(), multi);
});

test("invalid identifiers, extra parameters and ineligible metadata never trigger a file request", async t => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL) => {
    calls.push(String(input));
    return Response.json({ ...listing, metadata: { ...listing.metadata, private: true } });
  });
  for (const query of ["", "item=../abc", "item=bad%0Aname", "item=" + "x".repeat(101), "item=a&item=b", "item=a&url=https://example.org"]) {
    assert.equal((await GET(request(query))).status, 400);
  }
  assert.equal(calls.length, 0);
  assert.equal((await GET(request())).status, 404);
  assert.deepEqual(calls, ["https://archive.org/metadata/" + id]);
});

test("redirects stay on approved archive transport hosts and on the exact metadata file", async () => {
  for (const bad of [
    "https://archive.org.invalid" + path, "https://cdn.archive.org" + path, "https://127.0.0.1" + path,
    cdn.replace("https:", "http:"), cdn.replace("ia800001", "login@ia800001"), cdn.replace(".org", ".org:8443"),
    cdn.replace(name, "movie.mp4"), cdn.replace("/" + id + "/", "/different/"), cdn + "?next=example", cdn + "#fragment",
  ]) {
    let calls = 0;
    await assert.rejects(downloadArchiveTorrent(file, signal, async () => { calls++; return Response.redirect(bad); }));
    assert.equal(calls, 1, bad);
  }
  let count = 0;
  await assert.rejects(downloadArchiveTorrent(file, signal, async () => { count++; return Response.redirect(cdn); }));
  assert.equal(count, 4);
  await assert.rejects(downloadArchiveTorrent({ ...file, downloadUrl: cdn }, signal, async () => binary()));
});

test("stream limits, wrong content, declared length and item size prevent invalid downloads", async () => {
  await assert.rejects(downloadArchiveTorrent({ ...file, size: max + 1 }, signal, async () => binary()), TorrentTooLarge);
  await assert.rejects(downloadArchiveTorrent(file, signal, async () =>
    new Response(null, { headers: { "content-length": String(max + 1) } })), TorrentTooLarge);
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(max)); controller.enqueue(new Uint8Array(1)); },
    cancel() { cancelled = true; },
  });
  await assert.rejects(downloadArchiveTorrent(file, signal, async () => new Response(stream)), TorrentTooLarge);
  assert.equal(cancelled, true);
  await assert.rejects(downloadArchiveTorrent(file, signal, async () => new Response(single, { headers: { "content-type": "text/html" } })));
  await assert.rejects(downloadArchiveTorrent(file, signal, async () => binary("error")));
  await assert.rejects(downloadArchiveTorrent({ ...file, size: 7 }, signal, async () => binary()));
});

test("upstream errors are private and the local rate limit also applies to failed requests", async t => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls === 1) throw new DOMException("upstream detail", "TimeoutError");
    throw Error("upstream detail");
  });
  const get = () => GET(request("item=" + id, "192.0.2.6"));
  assert.equal((await get()).status, 504);
  const error = await get();
  assert.equal(error.status, 502);
  assert.doesNotMatch(await error.text(), /upstream detail/);
  for (let i = 2; i < 20; i++) await get();
  const limited = await get();
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  assert.equal(calls, 20);
});

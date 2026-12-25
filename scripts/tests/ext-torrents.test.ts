import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "../../app/api/torrents/ext/route";
import { extEntries, parseExtListing, searchExtEntries } from "../../lib/ext-torrent-list";
import { torrentHref, readBookmarks } from "../../lib/torrent-saves";
import { readTorrentFragment } from "../../lib/torrent-links";
import software from "../../lib/data/ext-public-results.json";
import films from "../../lib/data/ext-film-results.json";

const html = `<html><body><table><tr><td>
  <a href="/debian-netinst-100/">untrusted title</a>
  <a href="https://ext.to/debian-netinst-100/">duplicate</a>
  <a href="/debian-12-101/">other edition</a>
  <a href="https://ext.to.evil.example/debian-7/">bad hostname</a>
  <a href="//evil.example/debian-2/">bad authority</a>
  <a href="/browse/?q=debian">search link</a>
  <a href="/debian-audio-album-5/">audio</a>
  <a href="/tt33184638-123/">restricted</a>
  <!-- <a href="/other-result-55/">comment</a> -->
  <script>const fake = '<a href="/other-release-123/">x</a>'</script>
  <a href="/unrelated-linux-867/">unrelated</a>
</td></tr></table></body></html>`;
const request = (query:string) => GET(new Request("https://example.org/api/torrents/ext?" + query));

test("EXT.to indexes only canonical result pages, with exact links that survive a share", () => {
  const entries = parseExtListing(html);
  assert.deepEqual(entries.map(item=>item.title), ["debian netinst", "debian 12", "unrelated linux"]);
  assert.deepEqual(searchExtEntries(entries, "Debian ۱۲"), [entries[1]]);
  assert.deepEqual(searchExtEntries(entries, "دبیان ۱۲"), [entries[1]]);
  assert.deepEqual(searchExtEntries(entries, "inst"), []);
  assert.equal(parseExtListing(entries.map(i=>i.url).join("\n")).length, 3);
  assert.throws(() => parseExtListing("a".repeat(2_000_001)));
  const bookmark = entries[0];
  assert.deepEqual(readTorrentFragment(new URL(torrentHref(bookmark.id), "https://example.org").hash), bookmark);
  assert.deepEqual(readBookmarks(JSON.stringify([bookmark])), [{id:bookmark.id, title:bookmark.title}]);
  assert.ok(extEntries(software).length >= 20);
  assert.ok(extEntries(films).length);
});

test("the localized IMDb banner titles find their indexed releases in EXT.to", () => {
  const entries = extEntries(films);
  assert.equal(entries.length, films.length);
  for (const title of [
    "رستگاری در شاوشنک", "پدرخوانده", "شوالیهٔ تاریکی", "ارباب حلقه‌ها · بازگشت پادشاه", "داستان عامه‌پسند",
    "द शॉशैंक रिडेम्प्शन", "द गॉडफ़ादर", "द डार्क नाइट", "द रिटर्न ऑफ़ द किंग", "पल्प फ़िक्शन",
  ]) assert.ok(searchExtEntries(entries, title).length, title);
});

test("EXT.to API uses public search only, backs off on a challenge and distinguishes cached, indexed and empty results", async t => {
  const requests:string[] = [];
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?:RequestInit) => {
    requests.push(String(input));
    assert.equal(init?.redirect, "error");
    assert.equal(init?.credentials, "omit");
    assert.ok(init?.signal);
    return requests.length === 1 ? new Response(html,{headers:{"content-type":"text/html"}})
      : new Response("<title>Just a moment...</title>", {status:403});
  });
  for (const unsafe of ["q=http%3A%2F%2Fexample.org", "q=x", "q=music", "q=tt33184638", "q=Debian&url=file", "q=a&q=b"]) {
    assert.equal((await request(unsafe)).status,400);
  }
  const [a,b] = await Promise.all([request("q=Debian+netinst"),request("q=debian+netinst")]);
  const result = await a.json();
  assert.equal(result.source, "live");
  assert.equal(result.items.length, 1);
  assert.deepEqual(await b.json(), result);
  assert.deepEqual(requests, ["https://ext.to/browse/?q=debian+netinst"]);
  now += 6 * 60_000;
  const stale = await (await request("q=debian+netinst")).json();
  assert.equal(stale.source, "cache");
  assert.deepEqual(stale.items, result.items);
  const fallback = await (await request("q=ubuntu")).json();
  assert.equal(fallback.source, "index");
  assert.ok(fallback.items.length);
  const empty = await (await request("q=notinthiscatalog")).json();
  assert.equal(empty.source, "index");
  assert.deepEqual(empty.items, []);
  assert.equal(requests.length, 2);
});

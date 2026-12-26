import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "../../app/api/torrents/ext/route";
import { extEntries, parseExtDirectFile, parseExtListing, searchExtEntries } from "../../lib/ext-torrent-list";
import { GET as extFile } from "../../app/api/torrents/ext-file/route";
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

test("direct torrent links come from advertised metadata, never a guessed download endpoint", async t => {
  const page = "https://ext.to/debian-netinst-100/";
  const link = "https://ext.to/files/debian-netinst-100.torrent";
  const detail = `<html><a href="${link}">Download torrent</a><script><a href="https://ext.to/bad.torrent">bad</a></script></html>`;
  assert.equal(parseExtDirectFile(detail, page), link);
  assert.equal(parseExtDirectFile(detail + '<a href="https://other.example/other.torrent">Another file</a>', page), undefined);
  assert.equal(parseExtDirectFile('<title>Just a moment</title>' + detail, page), undefined);
  const listing = parseExtListing(`<a href="${page}">Debian</a><a href="${link}">file</a>`);
  assert.equal(listing[0].directUrl, link);
  const seen: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    seen.push(String(input));
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "error");
    return new Response(detail, {headers: {"content-type": "text/html"}});
  });
  const request = (url: string) => extFile(new Request("https://example.org/api/torrents/ext-file?item=" + encodeURIComponent(url)));
  assert.equal((await request("https://other.example/debian-100/")).status, 400);
  assert.deepEqual(await (await request(page)).json(), {status: "available", url: link});
  assert.deepEqual(seen, [page]);
});

test("swarm counts are only attached to their own explicitly labelled result row", () => {
  const entries=parseExtListing('<table><tr><td><a href="/debian-netinst-100/">Debian</a></td><td class="seeders">1,234</td><td class="leechers">56</td></tr><tr><td><a href="/ubuntu-101/">Ubuntu</a></td><td>12</td></tr></table>');
  assert.equal(entries[0].seeders,1234);
  assert.equal(entries[0].leechers,56);
  assert.equal(entries[1].seeders,undefined);
  assert.equal(entries[1].leechers,undefined);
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

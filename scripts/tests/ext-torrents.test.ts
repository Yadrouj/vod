import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "../../app/api/torrents/ext/route";
import { extEntries, parseExtDirectFile, parseExtListing, searchExtEntries } from "../../lib/ext-torrent-list";
import { GET as extFile } from "../../app/api/torrents/ext-file/route";
import { torrentHref, readBookmarks } from "../../lib/torrent-saves";
import { readTorrentFragment, torrentFormRedirect, torrentSearchHref } from "../../lib/torrent-links";
import { indexedExtResults } from "../../lib/ext-torrent-index";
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

test("short and translated episode searches find the same EXT releases", () => {
  const season = indexedExtResults("Harry Potter S01");
  assert.ok(season.length);
  for (const query of ["Harry Potter s1", "هری پاتر فصل ۱", "हैरी पॉटर सीज़न 1"]) {
    assert.deepEqual(indexedExtResults(query), season, query);
  }
  const episode = indexedExtResults("Harry Potter s01e02");
  assert.ok(episode.length && episode.length < season.length);
  for (const query of ["Harry Potter S1 E2", "Harry Potter S1E2", "هری پاتر فصل ۱ قسمت ۲", "हैरी पॉटर सीज़न 1 एपिसोड 2"]) {
    assert.deepEqual(indexedExtResults(query), episode, query);
  }
  const imported = extEntries(["/series-s1-e10-100/", "/series-s01e100-101/", "/series-season-1-episode-10-102/"]);
  assert.deepEqual(searchExtEntries(imported, "series s01e10"), [imported[0], imported[2]]);
  assert.deepEqual(indexedExtResults("torrent file Harry Potter"), indexedExtResults("Harry Potter"));
});

test("only explicit, unfiltered torrent commands change search pages", () => {
  const href = "/torrents?q=Debian";
  for (const q of ["دانلود فایل تورنت Debian", "دانلود تورنت Debian", "Debian فایل تورنت", "download torrent file Debian", "टॉरेंट Debian"]) {
    assert.equal(torrentFormRedirect({ q }), href, q);
  }
  const q = "torrent Debian";
  assert.equal(torrentFormRedirect({ q, type: "all", section: "", year: "All", minScore: "" }), href);
  assert.equal(torrentFormRedirect({ q, kind: "series" }), href);
  for (const params of [{ q, collection: "best-series" }, { q, section: "latest-series" }, { q, year: "2000" },
    { q, country: "India" }, { q, kind: "music" }, { q, type: "music" }, { q: [q, "other"] },
    { q: "Harry Potter" }, { q: "The Torrent" }, { q: "Torrent of Fire" }, { q: "Torrential rain" },
    { q: "torrent https://example.org/private" }, { q: "دانلود آلبوم" }]) {
    assert.equal(torrentFormRedirect(params), undefined, JSON.stringify(params));
  }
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

test("the server can render localized EXT results without contacting another provider", () => {
  for (const q of ["جدایی نادر از سیمین", "tt3707104", "سریال بریکینگ بد", "इंसेप्शन", "Inception.torrent"]) {
    const matches = indexedExtResults(q, "movies");
    assert.ok(matches.length, q);
    assert.ok(matches.every(row => row.kind === "ext" && row.url.startsWith("https://ext.to/")));
    assert.deepEqual(indexedExtResults(q, "software"), []);
  }
  assert.ok(indexedExtResults("دبیان", "software").length > 0);
  assert.deepEqual(indexedExtResults("debian", "texts"), []);
  assert.deepEqual(indexedExtResults("tt33184638"), []);
  assert.equal(torrentSearchHref("Debian", true), undefined);
  assert.equal(torrentSearchHref("Debian.torrent", true), "/torrents?q=Debian");
  assert.equal(torrentSearchHref("EXT.to Harry Potter", true), "/torrents?q=Harry+Potter");
  assert.equal(torrentSearchHref("فایل تورنت Debian"), "/torrents?q=Debian");
  assert.equal(torrentSearchHref("torrent"), undefined);
  assert.equal(torrentSearchHref("torrent", true), "/torrents");
  assert.equal(torrentSearchHref("torrent https://example.org/private"), undefined);
});

test("category searches use live rows with EXT's Seeds and Leechs labels, keeping indexed matches if the page is empty", async t => {
  const listing = `<table>
    <tr><td><a href="/sample-debian-100/">Debian</a> Posted in <a href="/applications/">Apps</a></td>
      <td><span>Size</span> 1.35 GB</td><td><span>Seeds</span> 1,201</td><td><span>Leechs</span> 0</td></tr>
    <tr><td><a href="/sample-film-101/">sample</a> Posted in <a href="/tv/">TV</a></td>
      <td class="seeds">22</td><td data-label="Leechs">8</td></tr>
  </table>`;
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    ++calls;
    return new Response(calls === 1 ? listing : "No results found", {headers: {"content-type": "text/html"}});
  });
  const app = await (await request("q=sample&type=software")).json();
  assert.equal(app.source, "live");
  assert.deepEqual(app.items.map((row: typeof app.items[number]) => [row.title,row.sizeLabel,row.seeders,row.leechers]), [["sample debian","1.35 GB",1201,0]]);
  const show = await (await request("q=sample&type=movies")).json();
  assert.deepEqual(show.items.map((row: typeof show.items[number]) => [row.title,row.seeders,row.leechers]), [["sample film",22,8]]);
  assert.equal(calls, 1);
  const empty = await (await request("q=Inception&type=movies")).json();
  assert.equal(empty.source, "index");
  assert.ok(empty.items.length > 0);
  assert.equal(calls, 2);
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

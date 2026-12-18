import test from "node:test";
import assert from "node:assert/strict";
import { parseDocumentaryListing, refreshDocumentaries } from "../scrape-documentaries.mjs";
import { DOCUMENTARY_SOURCES, documentaryTitleUrl } from "../../lib/documentary-sources.mjs";

const source = DOCUMENTARY_SOURCES[1];
const listing = [
  '<h2><a href="/the-rescue-2021/">دانلود فیلم نجات The Rescue 2021 رایگان با زیرنویس فارسی</a></h2>',
  '<h3><a href="/the-rescue-2021/#ref">duplicate</a></h3>',
  '<h2><a href="https://outside.example/the-rescue-2021/">third party</a></h2>',
  '<h2><a data-href="/data-fake-2026/">not a link</a></h2>',
  '<h2><a href="/movie-2026.mp4">media file</a></h2>',
].join("");
test("documentaries extract title-page links only and keep Persian/English text", () => {
  assert.deepEqual(parseDocumentaryListing(listing, source), [
    { url:"https://filmekade.ir/the-rescue-2021/", title:"نجات The Rescue 2021", year:2021 },
  ]);
  assert.equal(documentaryTitleUrl("https://filmekade.ir@other.example/rescue-2021/", source.url), null);
  assert.equal(documentaryTitleUrl("/login-2026/", source.url), null);
});

test("refresh does not follow challenges, redirects, or robots restrictions and preserves last good entries", async () => {
  const seen = [];
  const fake = async (value, options) => {
    const url = new URL(value);
    seen.push(url.href);
    assert.equal(options.redirect, "manual");
    const headers = {"Content-Type":"text/html"};
    if (url.pathname === "/robots.txt") return new Response(url.host==="hexdl.com" ? "User-agent: *\nDisallow: /genre-movies/" : "User-agent: *\nAllow: /", {headers});
    if (url.host==="topfilme.ir") return new Response("verification", {status:418,headers});
    return new Response(listing, {headers});
  };
  const items = [{url:"https://topfilme.ir/example-2024/",title:"Example",year:2024}];
  const result = await refreshDocumentaries({topfilme:{items}},fake);
  assert.equal(result.filmekade.status, "updated");
  assert.equal(result.filmekade.items.length, 1);
  assert.equal(result.hexdl.status, "unavailable");
  assert.ok(!seen.includes(DOCUMENTARY_SOURCES[0].url));
  assert.equal(result.topfilme.status, "unavailable");
  assert.deepEqual(result.topfilme.items, items);
});

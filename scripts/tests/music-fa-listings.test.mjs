import assert from "node:assert/strict";
import test from "node:test";
import { parseListing } from "../scrape-musics-fa.mjs";

const root = "https://musics-fa.com";
const image = root + "/wp-content/uploads/2026/12/example.webp";
const card = (href, title = "آهنگ آزمایشی") => [
  '<article class="card">',
  '<a href="/download-song/111/" class="cover"><img src="placeholder" data-src="' + image + '"></a>',
  '<div class="line"><div><a href="' + href + '" class="primary label">' + title + "</a>",
  "<small>خواننده آزمایشی</small></div>",
  '<a class="getSong" href="/download-song/222/">دانلود</a></div></article>',
].join("");

test("Musics-fa newest cards include the title, artist and image and skip repeated shelves", () => {
  const rows = parseListing([
    '<section id="newest">', card("/download-song/01234?from=home"), "</section>",
    '<section id="madahiShelf">', card("/download-song/42/"), "</section>",
    '<section id="trend">', card("/download-song/43/"), "</section>",
  ].join(""));
  assert.equal(rows.length, 1);
  const [track] = rows;
  assert.equal(track.sourceUrl, root + "/download-song/01234/");
  assert.equal(track.title, "آهنگ آزمایشی");
  assert.equal(track.artist.name, "خواننده آزمایشی");
  assert.equal(track.coverUrl, image);
  assert.equal(track.matchKey, "خواننده آزمایشی آهنگ آزمایشی");
  assert.deepEqual(track.sources, []);
});

test("empty and invalid card links do not get replaced with a neighboring link", () => {
  assert.deepEqual(parseListing('<section id="newest"></section>' + card("/download-song/999/")), []);
  assert.deepEqual(parseListing(card("https://example.org/download-song/9/")), []);
  assert.deepEqual(parseListing(card("/download-song/123/other/")), []);
  assert.deepEqual(parseListing(card("/download-song/123/", "  ")), []);
});

test("legacy remix listings retain credits, category, stable song IDs and exclusions", () => {
  const url = root + "/download-song/01234/";
  const article = '<article><h2><a rel="bookmark" href="' + url + '">دانلود آهنگ آزمون</a></h2>' +
    '<time datetime="2026-12-10"></time><p>Download New Music BY : Test Artist | Example</p></article>';
  const [track] = parseListing(article, "ریمیکس");
  assert.equal(track.title, "Example");
  assert.equal(track.artist.name, "Test Artist");
  assert.equal(track.category, "ریمیکس");
  assert.equal(track.publishedAt, "2026-12-10");
  assert.equal(track.id, parseListing(card("/download-song/01234"))[0].id);
  assert.deepEqual(parseListing(article.replace("New Music", "New Madahi")), []);
});

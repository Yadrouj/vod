import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { classicSources } from "../../lib/classic-sources";

const require = createRequire(import.meta.url);
require.extensions[".css"] = module => { module.exports = {}; };
const { ClassicFilmShelf, classicHomeFilms } = require("../../components/classic-film-shelf.tsx") as typeof import("../../components/classic-film-shelf");

const card = (imdbCode: string, imdbVotes: number) => ({ imdbCode, imdbVotes, year: 1969, posterUrl: "/poster.jpg" });
const cow = card("old-iranian-1348046", 8829);
const samad = card("old-iranian-1352033", 427);

test("the landing row ranks reviewed films and excludes titles appearing elsewhere or without art", () => {
  const eligible = classicSources.slice(0, 12).map((row, i) => card(row.id, i));
  const films = classicHomeFilms([
    card("youtube-only", 50000), ...eligible, { ...cow, posterUrl: null },
  ], new Set([eligible[11].imdbCode]));
  assert.deepEqual(films.map(item => item.votes), [10, 9, 8, 7, 6, 5, 4, 3]);
  assert.equal(renderToStaticMarkup(<ClassicFilmShelf locale="fa" films={[]} />), "");
});

test("the classics row links directly to each player, all playable films and the full archive", () => {
  const films = classicHomeFilms([samad, cow], new Set());
  for (const [locale, title, direct, embedded, year] of [
    ["fa", "فیلم‌های قدیمی ایرانی", "پخش مستقیم", "پخش از منبع", "۱۳۴۸"],
    ["hi", "पुरानी ईरानी फ़िल्में", "सीधे देखें", "वेब प्लेयर", "1969"],
    ["en", "Iranian classics", "Direct", "Web player", "1969"],
  ] as const) {
    const html = renderToStaticMarkup(<ClassicFilmShelf locale={locale} films={films} />);
    for (const label of [title, direct, embedded, year]) assert.ok(html.includes(label));
    assert.match(html, /id="classics"/);
    assert.match(html, /href="\/classics"/);
    assert.match(html, /href="\/browse\?section=old-iranian-films"/);
    assert.match(html, /href="\/watch\/old-iranian-1348046"/);
    assert.match(html, /href="\/watch\/old-iranian-1352033"/);
    assert.equal(html.match(/loading="lazy"/g)?.length, 2);
    assert.equal(html.match(/fetchPriority="low"/gi)?.length, 2);
    assert.doesNotMatch(html, /rel="preload"|youtu\.be|aparat\.com|\.webm/);
  }
});

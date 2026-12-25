import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { indianFilmShelves } from "../../lib/indian-films";
import type { VodCard } from "../../lib/types";

const require = createRequire(import.meta.url);
require.extensions[".css"] = module => { module.exports = {}; };
const { IndianFilmShelves } = require("../../components/indian-shelves.tsx") as typeof import("../../components/indian-shelves");

const now = Date.parse("2026-04-01T00:00:00Z");
const film = (id: string, overrides: Partial<VodCard> = {}): VodCard => ({
  id, imdbCode: id, type: "movie", title: id, year: 2024, imdbVotes: 12_000, imdbRating: 8.1,
  countries: ["India"], languages: ["Tamil"], genres: [], posterUrl: "/poster.jpg", backdropUrl: null,
  runtimeMinutes: 120, overview: null, qualities: ["1080p"], groups: ["Original"], linksCount: 1, ...overrides,
});

test("India uses production country, full-length availability and release status", () => {
  const items = [
    film("regional", { countries: ["IN"] }), film("international", { countries: ["UK", "India"] }),
    film("alias", { countries: [], persianCountries: ["هندوستان"] }), film("unrelated", { countries: ["US"], languages: ["Hindi"] }),
    film("series", { type: "series" }), film("no-files", { linksCount: 0 }), film("no-poster", { posterUrl: null }),
    film("preview", { groups: ["Trailer"] }), film("no-feature", { fullLengthLinksCount: 0 }),
    film("future-year", { year: 2027 }), { ...film("future-date"), releaseDate: "2026-10-18" },
    { ...film("unfinished"), productionStage: "Post-production" }, film("soon"), film("announced"), film("featured-elsewhere"),
  ];
  const shelves = indianFilmShelves(items, [
    { imdbCode: "soon", eventAt: "2026-01-12", releaseDate: null, status: "coming-soon", kind: "film" },
    { imdbCode: "announced", eventAt: "2026-01-12", releaseDate: "2026-08-15", status: "available", kind: "film" },
  ], now, new Set(["featured-elsewhere"]));
  assert.deepEqual(shelves.top.map(item => item.id), ["alias", "international", "regional"]);
  assert.deepEqual(shelves.latest, []);
});

test("rating with vote support and release chronology produce distinct, limited shelves without mutating the index", () => {
  const items = [
    film("winner", { imdbRating: 8.8, title: "A Film" }),
    film("duplicate-id", { imdbCode: "winner" }), film("duplicate-title", { title: "A-Film" }),
    film("tie", { imdbVotes: 30_000 }), film("tie2", { imdbVotes: 40_000 }),
    film("new", { year: 2026, imdbRating: 9.9, imdbVotes: 20 }),
    { ...film("older", { year: 2026, imdbVotes: 90 }), releaseDate: "2026-02-03" },
    film("year-only", { year: 2026, imdbVotes: 100, catalogUpdatedAt: "2026-04-01" }),
    ...Array.from({ length: 12 }, (_, index) => film("other" + index, { imdbVotes: 500 })),
  ];
  const shelves = indianFilmShelves(items, [
    { imdbCode: "new", eventAt: "2026-03-10", releaseDate: "2026-03-09", status: "available", kind: "film" },
  ], now);
  assert.deepEqual(shelves.top.map(item => item.id), ["winner", "tie2", "tie"]);
  assert.deepEqual(shelves.latest.slice(0, 3).map(item => item.id), ["new", "older", "year-only"]);
  assert.equal(shelves.latest.length, 8);
  assert.ok(shelves.latest.every(item => !item.id.includes("duplicate")));
  assert.equal(items[0].id, "winner");
});

test("server markup offers localized, anchored shelves, lazy art and visible metadata", () => {
  const shelves = indianFilmShelves([film("featured"), film("newcomer", { imdbVotes: 250 })], [], now);
  for (const [locale, title] of [["fa", "برترین فیلم‌های هندی"], ["hi", "नई भारतीय फ़िल्में"], ["en", "Top Indian films"]] as const) {
    const html = renderToStaticMarkup(<IndianFilmShelves shelves={shelves} locale={locale} />);
    assert.ok(html.includes(title));
    assert.match(html, /id="india"/);
    assert.equal(html.match(/data-indian-film=/g)?.length, 2);
    assert.equal(html.match(/loading="lazy"/g)?.length, 2);
    assert.equal(html.match(/fetchPriority="low"/gi)?.length, 2);
    assert.match(html, /country=India&amp;type=movie&amp;section=recent-films/);
    assert.match(html, /country=India&amp;type=movie&amp;section=best-movies/);
    assert.match(html, />featured</);
    assert.match(html, />2024</);
    assert.match(html, /IMDb 8.1/);
    assert.doesNotMatch(html, /rel="preload"/);
  }
});

import assert from "node:assert/strict";
import { mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { VodCard } from "../../lib/types";

test("cached hub ordering and bilingual facets follow each new catalog snapshot", async t => {
  const directory = await mkdtemp(join(tmpdir(), "sarvnema-browse-"));
  const previous = process.env.VOD_DATA_DIR;
  process.env.VOD_DATA_DIR = directory;
  t.after(async () => {
    if (previous === undefined) delete process.env.VOD_DATA_DIR;
    else process.env.VOD_DATA_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  });
  const { loadOldIranianVodIndex, browseVodIndex, selectVodSection } = await import("../../lib/vod-index");
  const file = join(directory, "vod-old-iranian.json");
  const card = (id: string, type: string, imdbRating: number): VodCard => ({
    id, imdbCode: id, title: id, type, year: 2026, imdbRating, imdbVotes: 0,
    genres: [], persianGenres: ["درام، کمدی"], countries: ["USA"], languages: ["en"],
    qualities: [], groups: [], posterUrl: null, backdropUrl: null, runtimeMinutes: null, overview: null, linksCount: 1,
  });
  const publish = async (items: VodCard[]) => writeFile(file, JSON.stringify({
    totalTitles: items.length, items, filters: {}, sections: [{ id: "best-movies", items: [] }],
  }));
  await publish([card("movie-low", "movie", 5), card("series", "series", 9), card("movie-high", "movie", 8)]);
  const first = await loadOldIranianVodIndex();
  const result = browseVodIndex(first, { type: "movie", genre: "کمدی", country: "آمریکا", language: "English" });
  assert.deepEqual(result.items.map(item => item.id), ["movie-high", "movie-low"]);
  assert.equal(browseVodIndex(first, { country: "2024" }).total, 0);
  assert.equal(browseVodIndex(first, { type: "series" }).total, 1);
  assert.equal(browseVodIndex(first, { section: "unknown" }).total, 3);
  selectVodSection(first.items, "best-movies").reverse();
  assert.equal(browseVodIndex(first, { type: "movie", page: "2" }, 1).items[0].id, "movie-low");
  const now = Date.now() + 120_000;
  await publish([card("new", "movie", 7)]);
  await utimes(file, new Date(now), new Date(now));
  t.mock.method(Date, "now", () => now);
  const next = await loadOldIranianVodIndex();
  assert.deepEqual(browseVodIndex(next, { type: "movie" }).items.map(item => item.id), ["new"]);
});

import assert from "node:assert/strict";
import test from "node:test";
import { buildHomePageData, homeCollection, localizeSection } from "../../lib/home-shelves";
import { browseVodIndex } from "../../lib/vod-index";

test("each homepage shelf opens the same ordered preview, with its own heading and no duplicates", async () => {
  const locale = "en";
  const home = await buildHomePageData(locale);
  for (const section of [...home.landingRails, ...Object.values(home.special)]) {
    const collection = await homeCollection(section.id, locale);
    assert.ok(collection, section.id);
    assert.equal(collection.title, localizeSection(section, locale).title);
    const ids = collection.items.map(item => item.imdbCode);
    assert.deepEqual(ids.slice(0, section.items.length), section.items.map(item => item.imdbCode), section.id);
    assert.equal(new Set(ids).size, ids.length, section.id);
  }
  for (const [id, preview] of [["wide", home.wideItems], ["india-top", home.indianFilms.top], ["india-new", home.indianFilms.latest]] as const) {
    const collection = await homeCollection(id, locale);
    assert.ok(collection, id);
    assert.deepEqual(collection.items.slice(0, preview.length), preview);
  }
  assert.equal(await homeCollection("unrecognized", locale), null);
});

test("pagination and filters operate within the collection and empty shelves stay empty", async () => {
  const home = await buildHomePageData("en");
  const { catalog, allIndia } = home.collectionData;
  const items = allIndia.top;
  assert.ok(items.length > 10);
  const params = { country: "India", type: "movie", section: "best-movies" };
  const next = browseVodIndex(catalog, { ...params, page: "2" }, 5, {}, items);
  assert.deepEqual(next.items, items.slice(5, 10));
  assert.equal(next.total, items.length);
  assert.equal(browseVodIndex(catalog, { type: "series" }, 5, {}, items).total, 0);
  assert.equal(browseVodIndex(catalog, {}, 5, {}, []).total, 0);
  const result = browseVodIndex(catalog, { q: items[0].title }, 5, {}, items);
  assert.ok(result.items.length && result.items.every(item => items.includes(item)));
});

import assert from "node:assert/strict";
import test from "node:test";
import { archiveFilters, archiveSearchHref } from "../../lib/browse-search";

test("collection searches use the same options without carrying prior results or pagination", () => {
  const params = new URLSearchParams({ collection: "india-top", section: "best-movies", country: "India",
    page: "2", batch: "3", offset: "40", year: "All", quality: "1080p", q: "before", type: "movie", token: "ignored" });
  const scope = archiveFilters(params);
  const form = new FormData();
  params.forEach((value, key) => form.set(key, value));
  assert.deepEqual(archiveFilters(form), scope);
  const url = new URL(archiveSearchHref(scope.toString(), "  R&D  ", "series"), "https://example.test");
  assert.deepEqual(Object.fromEntries(url.searchParams), {collection:"india-top",section:"best-movies",
    country:"India", quality:"1080p", q:"R&D",type:"series"});
  assert.equal(archiveSearchHref("", "test", "all"), "/browse?q=test");
});

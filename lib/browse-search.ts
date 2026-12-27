import type { SearchKind } from "./vod-search-order";

// The same filters must reach suggestions, Enter, and the View all link.
// Query, type, offset and pagination belong to the new search.
export function archiveFilters(source: URLSearchParams | FormData) {
  const scope = new URLSearchParams();
  for (const key of ["collection", "section", "country", "language", "genre", "year", "quality", "minScore"]) {
    const value = source.get(key);
    if (typeof value === "string" && value && value !== "All" && value !== "all") scope.set(key, value);
  }
  return scope;
}

export function archiveSearchHref(scope: string, query: string, kind: SearchKind) {
  const params = new URLSearchParams(scope);
  if (query.trim()) params.set("q", query.trim());
  if (kind !== "all") params.set("type", kind);
  return "/browse" + (params.size ? "?" + params : "");
}

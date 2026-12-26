import { readFileSnapshot, type FileSnapshot } from "./file-snapshot";
import path from "node:path";
import { classicSource } from "./classic-sources";
import { enrichOldIranianCard } from "./old-iranian-media";
import type { VodCard, VodCatalogIndex } from "./types";
import { compareSearchRank, type SearchRankingSignals } from "./vod-search-order";
import { matchVodSearch } from "./vod-search-match";
import { persianTitleOrFallback } from "./title-display";
import { addMoviezlandProfiles } from "./moviezland-profiles";
import { cachedFamilyMovieCount, familyMovieReleaseRevision } from './familymovie-release';
import { catalogFacets, facetValue, matchesFacet, normalizeCardFacets } from './catalog-facets.mjs';
import { applyCurrentVideoReleaseIndex } from './current-video-release';
import { canonicalVodIndex, loadVodIdentities, type VodIdentityRegistry } from './vod-identities';
import {loadSearchMetadata} from './vod-search-metadata';

export const HOME_SECTIONS = [
  "top-imdb",
  "recent-films",
  "old-iranian-films",
  "best-series",
  "best-movies",
  "kids",
  "animation",
  "latest-animation",
] as const;

export const SECTION_LABELS: Record<string, string> = {
  "top-imdb": "Top 250 IMDb",
  "persian-movies": "Persian Movies",
  "old-iranian-films": "Old Iranian Films",
  "recent-films": "Recent Films",
  "best-series": "Best Series",
  "best-movies": "Best Movies",
  kids: "Kids",
  animation: "Animation",
  "latest-animation": "New Animation",
};

export type BrowseParams = {
  section?: string;
  q?: string;
  type?: string;
  genre?: string;
  country?: string;
  language?: string;
  year?: string;
  quality?: string;
  minScore?: string;
  page?: string;
};

const DATA_DIR = path.resolve(process.env.VOD_DATA_DIR || path.join(process.cwd(), "public", "data"));
const FILE_CHECK_INTERVAL_MS = Math.max(5_000, Number(process.env.VOD_DATA_CHECK_INTERVAL_MS || 30_000));
const indexCache: FileCache<VodCatalogIndex> = {};
const homeIndexCache: FileCache<VodCatalogIndex> = {};
const oldIranianIndexCache: FileCache<VodCatalogIndex> = {};
const enrichedIndexes = new WeakMap<VodCatalogIndex, { registry: VodIdentityRegistry; value: VodCatalogIndex }>();
const searchBases = new WeakMap<VodCatalogIndex, { registry: VodIdentityRegistry; value: VodCatalogIndex }>();
// The tsx server preloads the catalog and spelling dictionary before readiness.
// Next's page and API bundles have independent module caches in the same Node
// process. Reuse the warmed loaders (including their file refresh checks) there.
// Publisher availability remains local to the runtime that refreshed its URLs.
function createCatalogLoaders() {
  return {
    directory: DATA_DIR,
    async main(searchOnly: boolean) {
      const [index, registry] = await Promise.all([
        loadFreshJson(path.join(DATA_DIR, "vod-index.json"), indexCache), loadVodIdentities(), loadSearchMetadata(),
      ]);
      return searchOnly ? searchBase(index, true, registry) : enrichLegacyCards(index, true, registry);
    },
    async compact(classics: boolean) {
      const file = path.join(DATA_DIR, classics ? "vod-old-iranian.json" : "vod-home.json");
      const [index, registry] = await Promise.all([
        loadFreshJson(file, classics ? oldIranianIndexCache : homeIndexCache), loadVodIdentities(),
      ]);
      return enrichLegacyCards(index, !classics, registry);
    },
    matchVodSearch,
    // Only immutable, normalized snapshots participate. Changed files,
    // identities or availability create new arrays and release old sorts.
    sectionOrders: new WeakMap<VodCard[], Map<string, VodCard[]>>(),
  };
}

const runtime = globalThis as typeof globalThis & { sarvnemaVodCatalog?: ReturnType<typeof createCatalogLoaders> };
const loaders = process.env.NODE_ENV === "production" && runtime.sarvnemaVodCatalog?.directory === DATA_DIR
  ? runtime.sarvnemaVodCatalog : createCatalogLoaders();
if (process.env.NODE_ENV === "production") runtime.sarvnemaVodCatalog = loaders;
const { sectionOrders } = loaders;

export async function loadVodIndex(): Promise<VodCatalogIndex> {
  return withLiveAvailability(await loaders.main(false));
}

// Search fields do not change when one publisher renews a file URL.
export async function loadVodSearchIndex(): Promise<VodCatalogIndex> {
  return loaders.main(true);
}

export async function loadVodHomeIndex(): Promise<VodCatalogIndex> {
  return loaders.compact(false).then(withLiveAvailability).catch(() => loadVodIndex());
}

/** Avoid parsing the complete 21k-title catalog for the 901-title classic collection. */
export async function loadOldIranianVodIndex(): Promise<VodCatalogIndex> {
  return loaders.compact(true).then(withLiveAvailability).catch(() => loadVodIndex());
}

function searchBase(index: VodCatalogIndex, includeNew: boolean, registry: VodIdentityRegistry): VodCatalogIndex {
  const cached = searchBases.get(index);
  if (cached?.registry === registry) return cached.value;
  const supplemented = canonicalVodIndex(addMoviezlandProfiles(applyCurrentVideoReleaseIndex(index, includeNew), includeNew), registry);
  const value = { ...supplemented, items: supplemented.items.map(normalizeCardTitle) };
  sectionOrders.set(value.items, new Map());
  searchBases.set(index,{registry,value}); return value;
}
function enrichLegacyCards(index: VodCatalogIndex, includeNew: boolean, registry: VodIdentityRegistry): VodCatalogIndex {
  const cached = enrichedIndexes.get(index);
  if (cached?.registry === registry) return cached.value;
  // Suggestions and full browse share title identities, but suggestions don't
  // need facet counts or nine fully sorted category lists on first input.
  const base = searchBase(index,includeNew,registry);
  const enriched = { ...base };
  // Rebuild from the current cards, not stale/raw provider filter lists. This also
  // fixes existing on-disk indexes without overwriting live archive data.
  enriched.filters = { ...base.filters, ...catalogFacets(enriched.items) };
  const fullIndex = enriched.totalTitles === enriched.items.length;
  enriched.sections = enriched.sections.map(section => {
    const selected = selectSection(enriched.items, section.id);
    return { ...section, total: fullIndex ? selected.length : Math.max(section.total, selected.length), items: selected.slice(0, section.items.length || 15) };
  });
  enrichedIndexes.set(index, { registry, value: enriched });
  return enriched;
}

function normalizeCardTitle(item: VodCard): VodCard {
  const classic = classicSource(item.imdbCode) ?? classicSource(item.id);
  const enriched = enrichOldIranianCard(classic ? {
    ...item, linksCount:Math.max(item.linksCount,classic.files.length),
    fullLengthLinksCount:Math.max(item.fullLengthLinksCount ?? 0, classic.files.length, 1),
  } : item);
  return normalizeCardFacets({ ...enriched, persianTitle: persianTitleOrFallback(enriched) });
}

const liveIndexes=new WeakMap<VodCatalogIndex,{revision:string;value:VodCatalogIndex}>();
function withLiveAvailability(base:VodCatalogIndex) {
  const revision=familyMovieReleaseRevision(),cached=liveIndexes.get(base);
  if(cached?.revision===revision)return cached.value;
  const patch=(item:VodCard)=>{const count=cachedFamilyMovieCount(item);return count===undefined||count===item.fullLengthLinksCount?item:{...item,fullLengthLinksCount:count};};
  const items=base.items.map(patch);
  const value=items.every((item,i)=>item===base.items[i]) && !base.sections.some(s=>s.items.some(i=>patch(i)!==i))
    ? base : {...base,items,sections:base.sections.map(section=>({...section,items:section.items.map(patch)}))};
  if (value !== base) sectionOrders.set(items, new Map());
  liveIndexes.set(base,{revision,value});return value;
}

export function pickHero(index: VodCatalogIndex): VodCard | null {
  return (
    index.sections.find((section) => section.id === "top-imdb")?.items.find((item) => item.backdropUrl) ??
    index.sections[0]?.items[0] ??
    index.items[0] ??
    null
  );
}

export function browseVodIndex(
  index: VodCatalogIndex, params: BrowseParams, requestedPageSize = 30, signals: SearchRankingSignals = {},
  collection?: readonly VodCard[],
) {
  const pageSize = Math.min(200, Math.max(1, Math.floor(requestedPageSize) || 30));
  const requestedPage = Number(params.page ?? "1");
  const currentPage = Number.isFinite(requestedPage) ? Math.max(1, Math.floor(requestedPage)) : 1;
  const minScore = Number(params.minScore ?? "0") || 0;
  const needle = (params.q ?? "").trim().toLowerCase();
  const section = params.section || "all";
  const type = params.type || "all";
  const normalized = sectionOrders.has(index.items);
  const genre = facetFilter('genre', params.genre, normalized);
  const country = facetFilter('country', params.country, normalized);
  const language = facetFilter('language', params.language, normalized);
  const year = params.year || "All";
  const quality = params.quality || "All";

  const search = needle ? loaders.matchVodSearch(index.items, needle) : null;
  // The film and series hubs use the same rating order as the corresponding
  // home shelves. Reuse it for each page and each incremental archive batch.
  const order = section !== "all" ? section : type === "movie" ? "best-movies" : type === "series" ? "best-series" : "all";
  const sectioned = collection ?? (search && section==="all" ? search.items : selectSection(index.items, order));
  const matchingIds = search && (collection !== undefined || section !== "all") ? new Set(search.items.map(item => item.imdbCode)) : null;
  const filtered = sectioned.filter((item) => {
    const matchesQuery = !matchingIds || matchingIds.has(item.imdbCode);

    return (
      matchesQuery &&
      (type === "all" || item.type === type) &&
      (!genre || genre(item.genres, item.persianGenres)) &&
      (!country || country(item.countries, item.persianCountries)) &&
      (!language || language(item.languages, item.persianLanguages)) &&
      (year === "All" || String(item.year) === year) &&
      (quality === "All" || item.qualities.includes(quality)) &&
      (item.imdbRating ?? 0) >= minScore
    );
  });

  if (needle) filtered.sort(compareSearchRank(search?.matchedQuery || needle, signals));
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(currentPage, totalPages);
  const start = (page - 1) * pageSize;

  return {
    section,
    corrections: search?.corrections ?? [],
    matchedQuery: search?.matchedQuery ?? "",
    items: filtered.slice(start, start + pageSize),
    total: filtered.length,
    page,
    pageSize,
    totalPages,
  };
}

// Normalize the requested label once. Raw indexes from other callers may
// still contain bilingual, compound or non-canonical labels.
function facetFilter(kind: "genre" | "country" | "language", value: string | undefined, normalized: boolean) {
  if (!value || value.toLowerCase() === "all") return;
  if (!normalized) return (values: string[], persian?: string[]) => matchesFacet(kind, [...values, ...(persian ?? [])], value);
  const canonical = facetValue(kind, value);
  return (values: string[]) => Boolean(canonical && values.includes(canonical));
}

export function queryString(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== "All" && value !== "all" && value !== 0) {
      search.set(key, String(value));
    }
  }
  const value = search.toString();
  return value ? `?${value}` : "";
}

function selectSection(items: VodCard[], section: string) {
  const orders = sectionOrders.get(items);
  if (!orders) return sortSection(items, section);
  // Bound cache size to known sections, regardless of the URL parameters.
  const key = Object.hasOwn(SECTION_LABELS, section) ? section : "all";
  const cached = orders.get(key);
  if (cached) return cached;
  const selected = sortSection(items, key);
  orders.set(key, selected);
  return selected;
}

function sortSection(items: VodCard[], section: string) {
  if (section === "top-imdb") {
    return [...items].filter((item) => (item.imdbVotes ?? 0) >= 10000).sort(ratingSort).slice(0, 250);
  }
  if (section === "recent-films") {
    return [...items].filter((item) => item.type === "movie").sort(yearSort);
  }
  if (section === "persian-movies") {
    return [...items].filter(isPersianMovie).sort(yearSort);
  }
  if (section === "old-iranian-films") {
    return [...items].filter((item) => item.source === "old-iranian-archive").sort(yearSort);
  }
  if (section === "best-series") {
    return [...items].filter((item) => item.type === "series").sort(ratingSort);
  }
  if (section === "best-movies") {
    return [...items].filter((item) => item.type === "movie").sort(ratingSort);
  }
  if (section === "kids") {
    return [...items].filter((item) => hasGenre(item, ["family", "animation"])).sort(ratingSort);
  }
  if (section === "animation") {
    return [...items].filter((item) => hasGenre(item, ["animation"])).sort(ratingSort);
  }
  if (section === "latest-animation") {
    const animated = [...items].filter((item) => hasGenre(item, ["animation"])).sort(yearSort);
    const toyStoryFive = animated.find((item) => item.title.trim().toLowerCase() === "toy story 5");
    return toyStoryFive
      ? [toyStoryFive, ...animated.filter((item) => item.imdbCode !== toyStoryFive.imdbCode)]
      : animated;
  }
  return [...items].sort(ratingSort);
}

function isPersianMovie(item: VodCard) {
  if (item.source === "mihandownload") return true;
  const countries = item.countries.map((country) => country.toLowerCase());
  return item.type === "movie" && (
    countries.includes("iran") ||
    countries.includes("ایران")
  );
}

function ratingSort(a: VodCard, b: VodCard) {
  return (b.imdbRating ?? 0) - (a.imdbRating ?? 0) || (b.imdbVotes ?? 0) - (a.imdbVotes ?? 0);
}

function yearSort(a: VodCard, b: VodCard) {
  return (b.year ?? 0) - (a.year ?? 0) || ratingSort(a, b);
}

function hasGenre(item: VodCard, names: string[]) {
  const haystack = item.genres.map((genre) => genre.toLowerCase());
  return names.some((name) => haystack.includes(name));
}

type FileCache<T> = FileSnapshot<T>;

async function loadFreshJson<T>(file: string, cache: FileCache<T>): Promise<T> {
  return readFileSnapshot(file, cache, FILE_CHECK_INTERVAL_MS);
}

/** Full, unpaged section selection for API consumers such as bot adapters. */
export function selectVodSection(items: VodCard[], section: string) {
  const selected = selectSection(items, section);
  return sectionOrders.has(items) ? selected.slice() : selected;
}

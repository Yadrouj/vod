import {
  checkRateLimit,
  clientIp,
  publicCacheHeaders,
  rateLimitedResponse,
  rateLimitHeaders,
} from "@/lib/runtime-cache";
import { searchSuggestions } from "@/lib/search-service";
import { archiveFilters } from "@/lib/browse-search";
import { browseVodIndex, loadVodIndex, loadOldIranianVodIndex } from "@/lib/vod-index";
import { loadSearchRankingSignals } from "@/lib/search-popularity";
import { getLocale } from "@/lib/server-locale";
import { homeCollection } from "@/lib/home-shelves";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const startedAt = performance.now();
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim().slice(0, 160);
  const requestedLimit = Number(searchParams.get("limit") ?? 8);
  const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(Math.floor(requestedLimit), 6), 20) : 8;

  if (query.length < 2) {
    return Response.json(
      { items: [] },
      { headers: publicCacheHeaders({ browserSeconds: 15, edgeSeconds: 60 }) },
    );
  }

  const rate = checkRateLimit(`suggest:${clientIp(request)}`, 120, 60_000);
  if (!rate.allowed) return rateLimitedResponse(rate);

  const type = searchParams.get("type");
  const kind = type === "movie" || type === "series" ? type : "all";
  const scope = archiveFilters(searchParams);
  if (scope.size) {
    const params = Object.fromEntries(scope);
    const [index, collection, signals] = await Promise.all([
      params.section === "old-iranian-films" ? loadOldIranianVodIndex() : loadVodIndex(),
      params.collection ? getLocale().then(locale => homeCollection(params.collection, locale)) : null,
      loadSearchRankingSignals(),
    ]);
    const headers = { "Cache-Control": "private, max-age=30", Vary: "Cookie", ...rateLimitHeaders(rate) };
    if (params.collection && !collection) return Response.json({ items: [] }, { status: 404, headers });
    const result = browseVodIndex(index, { ...params, q: query, type: kind }, limit, signals, collection?.items);
    const items = result.items.map(({ title, persianTitle, imdbCode, id, year, type, posterUrl, imdbRating }) =>
      ({ title, persianTitle, imdbCode: imdbCode || id, year, type, posterUrl, imdbRating }));
    return Response.json({ items, corrections: result.corrections, matchedQuery: result.matchedQuery }, { headers });
  }
  const result = await searchSuggestions(query, limit, kind);
  return Response.json(
    { items: result.items, corrections: result.corrections, matchedQuery: result.matchedQuery, mode: result.mode },
    {
      headers: {
        ...publicCacheHeaders({ browserSeconds: 30, edgeSeconds: 600 }),
        ...rateLimitHeaders(rate),
        "Server-Timing": `search;dur=${(performance.now() - startedAt).toFixed(1)}`,
        "X-SarvNema-Cache": result.cache,
      },
    },
  );
}

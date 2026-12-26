import { boundedText } from "@/lib/archive-torrents";
import { extQuery, parseExtListing, searchExtEntries } from "@/lib/ext-torrent-list";
import { indexedExtResults } from "@/lib/ext-torrent-index";
import { validExtSearch, type ImportedTorrent } from "@/lib/torrent-links";
import { checkRateLimit, clientIp, normalizeSearchQuery, rateLimitedResponse, TtlLruCache } from "@/lib/runtime-cache";

export const runtime = "nodejs";

type Page = { items: ImportedTorrent[]; checkedAt: number };
const cache = new TtlLruCache<string, Page>(180, 24 * 60 * 60_000);
const pending = new Map<string, Promise<Page | null>>();
let retryAfter = 0;

async function readPublicPage(q: string): Promise<Page | null> {
  const url = new URL("https://ext.to/browse/");
  url.searchParams.set("q", q);
  try {
    const response = await fetch(url, {
      headers: { Accept: "text/html", "User-Agent": "SarvNema/1.0 (+https://sarvnema.ir) title search" },
      signal: AbortSignal.timeout(4500), redirect: "error", cache: "no-store", credentials: "omit",
    });
    if (!response.ok || response.redirected || !/^text\/html\b/i.test(response.headers.get("content-type") ?? "")) {
      await response.body?.cancel();
      retryAfter = Date.now() + ([403, 429].includes(response.status) ? 10 * 60_000 : 60_000);
      return null;
    }
    const html = await boundedText(response, 2_000_000);
    if (/cf-chl-|challenge-platform|<title>\s*Just a moment/i.test(html)) {
      retryAfter = Date.now() + 10 * 60_000;
      return null;
    }
    const entries = parseExtListing(html);
    if (!entries.length && !/no torrents found|no results found|\b0 torrents\b/i.test(html)) return null;
    return cache.set(q, { items: searchExtEntries(entries, q), checkedAt: Date.now() });
  } catch {
    retryAfter = Date.now() + 60_000;
    return null;
  }
}

export async function GET(request: Request) {
  const rate = checkRateLimit("ext-search:" + clientIp(request), 30, 60_000);
  if (!rate.allowed) return rateLimitedResponse(rate);
  const params = new URL(request.url).searchParams;
  const raw = params.get("q") ?? "";
  const type = params.get("type") ?? "all";
  if ((params.size !== 1 && !(params.size === 2 && params.has("type"))) ||
    params.getAll("q").length !== 1 || !["all", "movies", "software"].includes(type) ||
    !validExtSearch(raw) || !/[\p{L}\p{N}]/u.test(raw)) {
    return Response.json({ error: "INVALID_SEARCH", items: [] }, {status: 400});
  }
  const q = normalizeSearchQuery(extQuery(raw));
  const previous = cache.get(q);
  const headers = { "Cache-Control": "private, max-age=45" };
  const response = (page?: Page, source: "live" | "cache" | "index" = "index") => {
    const items = page?.items.filter(entry => type === "all" || entry.category === type) ?? [];
    if (items.length) return Response.json({ items, checkedAt: page?.checkedAt, source }, {headers});
    // A public page can be valid but unrelated or missing category labels.
    // Never let an empty response erase real matches from the local index.
    const indexed = indexedExtResults(q, type);
    return Response.json({ items: indexed, source: page && !indexed.length ? source : "index",
      ...(page ? { checkedAt: page.checkedAt } : {}) }, { headers });
  };
  if (previous && Date.now() - previous.checkedAt < 5 * 60_000) {
    return response(previous, "live");
  }
  let page = pending.get(q);
  if (!page && Date.now() >= retryAfter && checkRateLimit("ext-upstream", 25, 60_000).allowed) {
    page = readPublicPage(q).finally(() => pending.delete(q));
    pending.set(q, page);
  }
  const result = await page;
  if (result) return response(result, "live");
  if (previous) return response(previous, "cache");
  return response();
}

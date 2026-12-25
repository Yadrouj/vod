import { archiveQuery, archiveTypes, validArchiveId } from "@/lib/archive-torrents";
import { searchTorrents } from "@/lib/distribution-torrents";
import { checkRateLimit, clientIp, rateLimitedResponse, rateLimitHeaders, TtlLruCache } from "@/lib/runtime-cache";

export const runtime = "nodejs";
const cache = new TtlLruCache<string, ReturnType<typeof searchTorrents>>(240, 5 * 60_000);

export async function GET(request: Request) {
  const rate = checkRateLimit("archive-search:" + clientIp(request), 15, 60_000);
  if (!rate.allowed) return rateLimitedResponse(rate);
  const params = new URL(request.url).searchParams;
  const item = params.get("item"), raw = params.get("q")?.trim() ?? "";
  const query = archiveQuery(raw);
  const type = archiveTypes.find(value => value === (params.get("type") ?? "all"));
  if (!type || (item !== null ? !validArchiveId(item) || params.has("q") : raw.length > 120 || query.length < 2)) {
    return Response.json({ items: [], error: "INVALID_SEARCH" }, { status: 400 });
  }
  const input = item === null ? { query, type } : { item };
  const key = JSON.stringify(input);
  let pending = cache.get(key);
  if (!pending) {
    const upstream = checkRateLimit("archive-search-upstream", 45, 60_000);
    if (!upstream.allowed) return rateLimitedResponse(upstream);
    pending = cache.set(key, searchTorrents(input));
  }
  try {
    const items = await pending;
    return Response.json({ items }, { headers: { ...rateLimitHeaders(rate), "Cache-Control": "private, max-age=60" } });
  } catch {
    if (cache.get(key) === pending) cache.delete(key);
    return Response.json({ error: "ARCHIVE_UNAVAILABLE", items: [] }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

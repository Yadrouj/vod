import { hindiDiscoveryQuery } from "@/lib/hindi-discovery";
import { discover } from "@/lib/catalog-discovery";
import { checkRateLimit, clientIp, rateLimitedResponse, TtlLruCache } from "@/lib/runtime-cache";

export const runtime = "nodejs";
const queries = new TtlLruCache<string, ReturnType<typeof discover>>(256, 30_000);

export async function GET(request: Request) {
  const rate = checkRateLimit(`discover:${clientIp(request)}`, 90, 60_000);
  if (!rate.allowed) return rateLimitedResponse(rate);
  const params = new URL(request.url).searchParams;
  const query = (params.get("q") ?? "").trim();
  const kind = params.get("kind") ?? "all";
  const locale = params.get("locale") ?? "fa";
  if (query.length > 160 || (locale !== "fa" && locale !== "en" && locale !== "hi") ||
      (kind !== "all" && kind !== "film" && kind !== "series" && kind !== "music")) {
    return Response.json({ items: [] }, { status: 400 });
  }
  if (query.length < 2) return Response.json({ items: [] });
  const key = JSON.stringify([query, kind, locale]);
  const previous = queries.get(key);
  const allowModel = !previous && kind !== "music" && checkRateLimit(`discover-model:${clientIp(request)}`, 20, 60_000).allowed &&
    checkRateLimit("discover-model-global", 100, 60_000).allowed;
  const pending = previous ?? queries.set(key, discover(locale === "hi" ? hindiDiscoveryQuery(query) : query, kind, locale, query, allowModel));
  try {
    return Response.json({ items: await pending }, { headers: { "Cache-Control": "private, max-age=30" } });
  } catch {
    if (queries.get(key) === pending) queries.delete(key);
    return Response.json({ items: [] }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

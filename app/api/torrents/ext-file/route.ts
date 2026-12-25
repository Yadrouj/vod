import { boundedText } from "@/lib/archive-torrents";
import { parseExtDirectFile } from "@/lib/ext-torrent-list";
import { parseTorrentLink } from "@/lib/torrent-links";
import { checkRateLimit, clientIp, rateLimitedResponse, TtlLruCache } from "@/lib/runtime-cache";

export const runtime = "nodejs";
type FileResult = { status: "available"; url: string } | { status: "unavailable" | "blocked" };
const cache = new TtlLruCache<string, FileResult>(180, 5 * 60_000);
let retryAfter = 0;

export async function GET(request: Request) {
  const rate = checkRateLimit("ext-file:" + clientIp(request), 18, 60_000);
  if (!rate.allowed) return rateLimitedResponse(rate);
  const params = new URL(request.url).searchParams;
  const page = params.size === 1 ? parseTorrentLink(params.get("item") ?? "") : undefined;
  if (page?.kind !== "ext") return Response.json({ status: "invalid" }, {status: 400});
  const previous = cache.get(page.url);
  if (previous) return Response.json(previous);
  if (Date.now() < retryAfter) return Response.json({ status: "blocked" });
  if (!checkRateLimit("ext-file-upstream", 24, 60_000).allowed) return Response.json({ status: "blocked" });

  let result: FileResult = { status: "unavailable" };
  try {
    // Load only the public details HTML from the fixed EXT.to origin. The
    // resulting file URL is returned to the browser, never fetched here.
    const response = await fetch(page.url, {
      headers: { Accept: "text/html", "User-Agent": "SarvNema/1.0 (+https://sarvnema.ir) metadata search" },
      redirect: "error", credentials: "omit", signal: AbortSignal.timeout(6000), cache: "no-store",
    });
    if (!response.ok || response.redirected || !/^text\/html\b/i.test(response.headers.get("content-type") ?? "")) {
      await response.body?.cancel();
      if (response.status === 403 || response.status === 429) {
        retryAfter = Date.now() + 10 * 60_000;
        result = { status: "blocked" };
      }
    } else {
      const html = await boundedText(response, 2_000_000);
      if (/cf-chl-|challenge-platform|<title>\s*Just a moment/i.test(html)) {
        retryAfter = Date.now() + 10 * 60_000;
        result = { status: "blocked" };
      } else {
        const url = parseExtDirectFile(html, page.url);
        if (url) result = { status: "available", url };
      }
    }
  } catch {
    retryAfter = Date.now() + 60_000;
    result = { status: "blocked" };
  }
  return Response.json(cache.set(page.url, result), {headers: {"Cache-Control":"private, max-age=45"}});
}

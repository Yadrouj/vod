import { archiveTorrentById, validArchiveId } from "@/lib/archive-torrents";
import { checkRateLimit, clientIp, rateLimitHeaders, rateLimitedResponse } from "@/lib/runtime-cache";
import { downloadArchiveTorrent, TorrentTooLarge } from "@/lib/torrent-download";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const rate = checkRateLimit("torrent-download:" + clientIp(request), 20, 60_000);
  if (!rate.allowed) return rateLimitedResponse(rate);
  const headers = {
    ...rateLimitHeaders(rate),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  const fail = (status: number, code: string, error: string) => Response.json({ code, error }, { status, headers });
  const params = new URL(request.url).searchParams;
  const id = params.get("item");
  if (params.size !== 1 || !validArchiveId(id)) {
    return fail(400, "INVALID_ITEM", "شناسهٔ آرشیو معتبر نیست.");
  }

  try {
    const item = await archiveTorrentById(id);
    if (!item || item.id !== id) return fail(404, "TORRENT_UNAVAILABLE", "فایل تورنت برای این اثر در دسترس نیست.");
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]);
    const bytes = await downloadArchiveTorrent(item, signal);
    return new Response(new Uint8Array(bytes), { headers: {
      ...headers,
      "Content-Type": "application/x-bittorrent",
      "Content-Disposition": `attachment; filename="${id}_archive.torrent"`,
      "Content-Length": String(bytes.length),
    } });
  } catch (error) {
    if (error instanceof TorrentTooLarge) return fail(413, "TORRENT_TOO_LARGE", "حجم فایل تورنت بیش از ۴ مگابایت است.");
    if (error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name)) {
      return fail(504, "ARCHIVE_TIMEOUT", "آرشیو به‌موقع پاسخ نداد. دوباره تلاش کنید.");
    }
    return fail(502, "TORRENT_DOWNLOAD_FAILED", "دریافت فایل تورنت از آرشیو ناموفق بود. دوباره تلاش کنید.");
  }
}

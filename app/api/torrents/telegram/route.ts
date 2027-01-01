import { SITE_ORIGIN, APP_WEB_ORIGIN } from "@/lib/app-origin";
import { validArchiveId } from "@/lib/archive-torrents";
import { searchTorrents } from "@/lib/distribution-torrents";
import { checkRateLimit, clientIp } from "@/lib/runtime-cache";
import { validateDirectoryFile } from "@/lib/torrent-directory";
import { downloadArchiveTorrent, readTorrent, TorrentTooLarge } from "@/lib/torrent-download";
import { maxPayload } from "@/lib/torrent-payload";
import { magnetMetadata } from "@/lib/torrent-peers";
import { botUsername, partBytes, telegramRecipient } from "@/lib/torrent-telegram";
import { TorrentTransfers } from "@/lib/torrent-transfers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const transfers = new TorrentTransfers();
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const errors: Record<string, number> = {
  unavailable: 502, no_metadata: 502, invalid: 400, expired: 410, login: 401, busy: 409, too_large: 413, limit: 429,
};
function fail(error: string) {
  return Response.json({ error }, { status: errors[error] || 400, headers });
}

export async function GET() {
  const name = await botUsername();
  return Response.json({ botUsername: name, partBytes, maxBytes: maxPayload }, { headers });
}

async function bodyBytes(request: Request, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) throw Error("invalid");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (Number(request.headers.get("content-length")) > limit) throw Error("too_large");
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw Error("too_large");
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally { await reader.cancel(); }
}

async function sourceBytes(item: unknown, url: unknown, request: Request) {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(18000)]);
  let source: string;
  if (validArchiveId(item) && !url) {
    const [row] = await searchTorrents({ item });
    if (!row || row.id !== item) throw Error("unavailable");
    if (!item.startsWith("distro-")) return downloadArchiveTorrent(row, signal);
    source = row.downloadUrl;
  } else if (!item && typeof url === "string" && validateDirectoryFile(url) && new URL(url).hostname === "ext.to") {
    source = url;
  } else {
    // For third-party directories a user can choose the local .torrent file.
    // Never let an arbitrary URL or a redirected response select a server host.
    throw Error("invalid");
  }
  return readTorrent(await fetch(source, {
    signal, cache: "no-store", credentials: "omit", redirect: "error",
    headers: { Accept: "application/x-bittorrent, application/octet-stream", "Accept-Encoding": "identity" },
  }), null);
}

export async function POST(request: Request) {
  const ip = clientIp(request);
  const origin = request.headers.get("origin");
  if (origin && ![SITE_ORIGIN, APP_WEB_ORIGIN, "https://www.sarvnema.ir"].includes(origin) &&
      !(process.env.NODE_ENV !== "production" && origin === new URL(request.url).origin)) return fail("invalid");
  if (!checkRateLimit("torrent-telegram:" + ip, 100, 60000).allowed) return fail("limit");
  const type = request.headers.get("content-type")?.split(";")[0].trim();
  const upload = type === "application/x-bittorrent";
  if (!upload && type !== "application/json") return fail("invalid");
  try {
    const data = upload ? { action: "inspect" } : JSON.parse((await bodyBytes(request, 16384)).toString("utf8"));
    if (data?.action === "inspect") {
      if (!checkRateLimit("torrent-preview:" + ip, 10, 60000).allowed ||
        !checkRateLimit("torrent-preview-all", 40, 60000).allowed) return fail("limit");
      let bytes: Buffer;
      if (data.magnet !== undefined) {
        if (typeof data.magnet !== "string" || data.publicLookup !== true || data.item || data.url) return fail("invalid");
        if (!checkRateLimit("torrent-magnet:" + ip, 3, 60000).allowed ||
            !checkRateLimit("torrent-magnet-all", 8, 60000).allowed) return fail("limit");
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(24000)]);
        try { bytes = await magnetMetadata(data.magnet, signal); }
        catch (error) { return fail(error instanceof Error && error.message === "invalid" ? "invalid" : "no_metadata"); }
      } else bytes = upload ? await bodyBytes(request, 4 * 1024 * 1024) : await sourceBytes(data.item, data.url, request);
      try { return Response.json(transfers.inspect(bytes), { headers }); }
      catch (error) { return fail(error instanceof Error && error.message === "unavailable" ? "unavailable" : "invalid"); }
    }
    if (data?.action === "pair") {
      if (typeof data.ticket !== "string" || !Number.isInteger(data.index)) return fail("invalid");
      if (!checkRateLimit("torrent-pair:" + ip, 10, 60000).allowed) return fail("limit");
      return Response.json(transfers.pair(data.ticket, data.index), { headers });
    }
    if (data?.action === "redeem") {
      if (typeof data.code !== "string" || data.code.length > 24) return fail("invalid");
      const chat = typeof data.auth === "string" && telegramRecipient(data.auth, process.env.BOT_API_TOKEN?.trim() || "");
      if (!chat) return fail("login");
      if (!checkRateLimit("torrent-redeem:" + chat, 6, 60000).allowed ||
          !checkRateLimit("torrent-redeem-ip:" + ip, 24, 60000).allowed) return fail("limit");
      return Response.json(transfers.redeem(chat, data.code), { headers });
    }
    if (data?.action === "start") {
      if (data.authorized !== true || typeof data.ticket !== "string" || !Number.isInteger(data.index)) return fail("invalid");
      const chat = telegramRecipient(data.auth, process.env.BOT_API_TOKEN?.trim() || "");
      if (!chat) return fail("login");
      return Response.json(transfers.enqueue(chat, data.ticket, data.index), { status: 202, headers });
    }
    if ((data?.action === "status" || data?.action === "cancel") && typeof data.job === "string") {
      return Response.json(transfers.status(data.job, data.action === "cancel"), { headers });
    }
    return fail("invalid");
  } catch (error) {
    if (error instanceof SyntaxError) return fail("invalid");
    if (error instanceof TorrentTooLarge) return fail("too_large");
    return fail(error instanceof Error && Object.hasOwn(errors, error.message) ? error.message : "unavailable");
  }
}

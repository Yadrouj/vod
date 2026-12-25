import { createReadStream } from "node:fs";
import { localMusicInfo, localMusicPath } from "./music-library-availability";
import { Readable } from "node:stream";
import type { MusicSource, MusicTrack } from "@/lib/music-types";
import { musicAttachment } from "@/lib/music-download";

const AUDIO_CONTENT_TYPE = "audio/mpeg";

/** Old bookmarks and cached queues may still refer to a missing archive file.
 * Resolve only a catalogued alternate for this exact ID, through our own relay. */
export function missingLibraryResponse(track: MusicTrack, download = false) {
  const alternate = track.sources.find(source =>
    source.provider !== "melodify" && source.available !== false && source.playback !== false &&
    /^https?:\/\//i.test(source.url) && (download || source.kind === "stream"));
  if (alternate) {
    const params = new URLSearchParams({ id: track.id, url: alternate.url });
    if (download) params.set("download", "1");
    return new Response(null, { status: 307, headers: {
      Location: "/api/music/media?" + params, "Cache-Control": "no-store",
    } });
  }
  return Response.json({ error: "The music archive file is not available on this server.", code: "MUSIC_LIBRARY_UNAVAILABLE" },
    { status: 503, headers: { "Cache-Control": "no-store", "X-Sarvnema-Media-Error": "library-unavailable" } });
}

/**
 * Streams one catalogued Melodify file from the read-only host mount.
 * The filename comes from the imported catalog, never from a request, and is
 * still checked against the configured root before opening it.
 */
export async function streamMelodifyFile(request: Request, track: MusicTrack, source: MusicSource, download = false) {
  const filename = source.basePath;
  const filePath = localMusicPath(process.env.MELODIFY_LIBRARY_DIR?.trim() || "", source);
  if (!filePath || !filename) return null;
  const info = await localMusicInfo(filePath);
  if (!info) return null;

  const range = parseRange(request.headers.get("range"), info.size);
  if (range === "invalid") {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}`, "Accept-Ranges": "bytes" } });
  }
  const start = range?.start ?? 0;
  const end = range?.end ?? Math.max(0, info.size - 1);
  const stream = createReadStream(filePath, { start, end });
  const headers = new Headers({
    "Content-Type": AUDIO_CONTENT_TYPE,
    "Content-Length": String(end - start + 1),
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400, immutable",
    "X-Content-Type-Options": "nosniff",
    ETag: `W/\"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}\"`,
    "Last-Modified": info.mtime.toUTCString(),
  });
  if (range) headers.set("Content-Range", `bytes ${start}-${end}/${info.size}`);
  if (download) headers.set("Content-Disposition", musicAttachment(track.persianTitle || track.title || "SarvNema", `https://sarvnema.local/${encodeURIComponent(filename)}`));
  return new Response(Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>, { status: range ? 206 : 200, headers });
}

function parseRange(value: string | null, size: number): { start: number; end: number } | "invalid" | null {
  if (!value) return null;
  const match = value.match(/^bytes=(\d*)-(\d*)$/u);
  if (!match) return "invalid";
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2] || 0));
  let end = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) return "invalid";
  end = Math.min(end, size - 1);
  return { start, end };
}

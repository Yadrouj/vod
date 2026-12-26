import { createHash } from "node:crypto";
import { open } from "node:fs/promises";
import { decodeTorrent } from "./torrent-download";
import { allowedTorrentTitle } from "./torrent-directory";
import { peerPieces, supportsTracker } from "./torrent-peers";

export const maxPayload = 1_500_000_000;
const maxPiece = 8 * 1024 * 1024;
type Entry = { index: number; name: string; size: number; offset: number };
export type TorrentPayload = {
  files: Entry[]; infoHash: Buffer; pieces: Buffer; pieceLength: number; total: number;
  trackers: string[]; seeds: string[];
};
const decoder = new TextDecoder("utf-8", { fatal: true });
function segment(value: unknown) {
  if (!Buffer.isBuffer(value) || !value.length || value.length > 255) throw Error("invalid");
  const part = decoder.decode(value);
  if (!part.trim() || part === "." || part === ".." || /[\p{Cc}\p{Bidi_Control}/\\:%?#]/u.test(part)) throw Error("invalid");
  return part;
}

function strings(value: unknown) {
  return [value].flat(3).flatMap(item =>
    Buffer.isBuffer(item) && item.length < 512 ? [item.toString("utf8")] : []).slice(0, 40);
}

// Only trust known publisher web seed roots. Neither an uploaded file nor an EXT
// listing can turn this worker into a general HTTP client.
function seedBase(raw: string) {
  if (/^https?:\/\/archive\.org\/download\/$/.test(raw) ||
    /^https?:\/\/(?:ia\d{5,8}(?:\.us)?|dn\d{5,8}\.ca)\.archive\.org\/\d{1,3}\/items\/$/.test(raw) ||
    /^https?:\/\/releases\.ubuntu\.com\/\d{2}\.\d{2}(?:\.\d+)?\/$/.test(raw) ||
    /^https?:\/\/cdimage\.debian\.org\/debian-cd\/(?:current|[0-9.]+)\/amd64\/iso-cd\/$/.test(raw) ||
    /^https?:\/\/geo\.mirror\.pkgbuild\.com\/iso\/20\d\d\.\d\d\.\d\d\/$/.test(raw)) {
    return raw.replace(/^http:/, "https:");
  }
}

export function parsePayload(bytes: Buffer): TorrentPayload {
  const { root, info: wire } = decodeTorrent(bytes);
  const info = root.get("info");
  if (!(info instanceof Map) || !wire || info.get("private") || info.has("symlink path")) throw Error("invalid");
  const pieceLength = info.get("piece length"), pieces = info.get("pieces");
  if (typeof pieceLength !== "number" || pieceLength < 16384 || pieceLength > maxPiece ||
      !Buffer.isBuffer(pieces) || !pieces.length || pieces.length > 2_000_000) throw Error("invalid");
  const name = segment(info.get("name"));
  const multi = info.has("files");
  const entries = multi ? info.get("files") : [info];
  if (!Array.isArray(entries) || !entries.length || entries.length > 1024 || (multi && info.has("length"))) throw Error("invalid");
  let total = 0;
  const paths = new Set<string>();
  const files = entries.map((entry, index) => {
    if (!(entry instanceof Map) || entry.has("symlink path") || /[lp]/.test(String(entry.get("attr") || ""))) throw Error("invalid");
    const size = entry.get("length");
    const parts = multi ? entry.get("path") : [];
    if (!Array.isArray(parts) || (multi && !parts.length) || parts.length > 16 ||
        typeof size !== "number" || size < 0 || !Number.isSafeInteger(total + size)) throw Error("invalid");
    const path = [name, ...parts.map(segment)].join("/");
    // Boundary pieces can contain bytes from adjacent files. Enforce the
    // catalogue policy for the whole torrent before contacting a single peer.
    if (path.length > 700 || paths.has(path) || !allowedTorrentTitle(path) ||
        /\.(?:mp[23]|flac|aiff?|ac3|opus|oga|ogg|aac|wav|alac|wma|m4[ab]|ape|mid|midi|mka|dsf|dff)(?:\s|$)/i.test(path)) throw Error("invalid");
    paths.add(path);
    const offset = total;
    total += size;
    return { index, name: path, size, offset };
  });
  if (!total || Math.ceil(total / pieceLength) * 20 !== pieces.length) throw Error("invalid");
  const seeds = strings(root.get("url-list")).map(seedBase).filter((s): s is string => !!s);
  const trackers = [...strings(root.get("announce")), ...strings(root.get("announce-list"))].filter(supportsTracker);
  if (!seeds.length && !trackers.length) throw Error("unavailable");
  return { infoHash: createHash("sha1").update(wire).digest(), files, pieces: Buffer.from(pieces),
    pieceLength, total, trackers: [...new Set(trackers)], seeds: [...new Set(seeds)].slice(0, 3) };
}

async function* fetchRange(url: URL, start: number, end: number, size: number, signal: AbortSignal) {
  const suffix = url.pathname.replace(/^\/(?:download|[0-9]{1,3}\/items)\//, "/");
  for (let hop = 0; hop < 4; hop++) {
    signal.throwIfAborted();
    const res = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(240000)]),
      redirect: "manual", cache: "no-store", credentials: "omit", headers: {
        "Accept-Encoding": "identity", Range: "bytes=" + start + "-" + (end - 1),
      } });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      await res.body?.cancel();
      const next = new URL(res.headers.get("location") || "", url);
      if (url.hostname !== "archive.org" || !next.href.endsWith(suffix) ||
          !seedBase(next.href.slice(0, 1 - suffix.length))) throw Error("unavailable");
      url = next;
      continue;
    }
    const valid = res.status === 206 && res.headers.get("content-range") === "bytes " + start + "-" + (end - 1) + "/" + size ||
      res.status === 200 && !start && end === size;
    if (!valid || !res.body || Number(res.headers.get("content-length")) > end - start) {
      await res.body?.cancel();
      throw Error("unavailable");
    }
    let count = start;
    const reader = res.body.getReader();
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        count += value.length;
        if (count > end) throw Error("unavailable");
        yield value;
      }
    } finally { await reader.cancel(); }
    if (count !== end) throw Error("unavailable");
    return;
  }
  throw Error("unavailable");
}

// BEP 19. Stream the contiguous span across adjacent files to reconstruct
// complete boundary pieces, even when only a single PDF or video was chosen.
async function* webPieces(payload: TorrentPayload, first: number, last: number, seed: string, signal: AbortSignal) {
  const { pieceLength, total } = payload;
  const left = first * pieceLength, right = Math.min(total, (last + 1) * pieceLength);
  const files = payload.files.filter(f => f.size && f.offset < right && f.offset + f.size > left);
  if (files.length > 32) throw Error("unavailable");
  let filled = 0;
  const piece = Buffer.allocUnsafe(pieceLength);
  for (const file of files) {
    const url = new URL(file.name.split("/").map(encodeURIComponent).join("/"), seed);
    const from = Math.max(0, left - file.offset), to = Math.min(file.size, right - file.offset);
    for await (const chunk of fetchRange(url, from, to, file.size, signal)) {
      for (let i = 0; i < chunk.length;) {
        const length = Math.min(chunk.length - i, pieceLength - filled);
        piece.set(chunk.subarray(i, i + length), filled);
        i += length;
        filled += length;
        if (filled === pieceLength) {
          yield piece;
          filled = 0;
        }
      }
    }
  }
  if (filled) yield piece.subarray(0, filled);
}

export async function downloadPayload(payload: TorrentPayload, index: number, destination: string,
  signal: AbortSignal, progress: (bytes: number) => void, peers = peerPieces) {
  const { files, pieceLength, total, pieces } = payload;
  const file = files[index];
  if (!file?.size || file.size > maxPayload) throw Error("too_large");
  const end = file.offset + file.size;
  let next = Math.floor(file.offset / pieceLength), received = 0;
  const last = Math.floor((end - 1) / pieceLength);
  const output = await open(destination, "wx", 0o600);
  try {
    for (const seed of [...payload.seeds, null]) {
      signal.throwIfAborted();
      const source = seed ? webPieces(payload, next, last, seed, signal) :
        peers({ ...payload, firstPiece: next, lastPiece: last, signal });
      try {
        for await (const piece of source) {
          signal.throwIfAborted();
          const base = next * pieceLength;
          if (piece.length !== Math.min(pieceLength, total - base) ||
            !createHash("sha1").update(piece).digest().equals(pieces.subarray(next * 20, next * 20 + 20))) break;
          const part = piece.subarray(Math.max(0, file.offset - base), Math.min(piece.length, end - base));
          const { bytesWritten } = await output.write(part, 0, part.length, received);
          if (bytesWritten !== part.length) throw Error("disk");
          received += bytesWritten;
          progress(received);
          if (++next > last && received === file.size) return;
        }
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof Error && (error.message === "disk" || "code" in error && error.code === "ENOSPC")) throw Error("busy");
        // Preserve the verified prefix and try the next source from that piece.
      }
    }
    throw Error("no_peers");
  } finally { await output.close(); }
}

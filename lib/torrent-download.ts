import { validArchiveId, type ArchiveTorrent } from "./archive-torrents";

const maxBytes = 4 * 1024 * 1024;
const redirects = new Set([301, 302, 303, 307, 308]);
const storageHost = /^(?:ia\d{5,8}(?:\.us)?|dn\d{5,8}\.ca)\.archive\.org$/;
type Entry = Pick<ArchiveTorrent, "id" | "downloadUrl" | "size">;

export class TorrentTooLarge extends Error {}

function allowedLocation(url: URL, id: string) {
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash || url.search) return false;
  const path = "/" + id + "/" + id + "_archive.torrent";
  if (url.hostname === "archive.org") return url.pathname === "/download" + path;
  if (!storageHost.test(url.hostname)) return false;
  return url.pathname === "/download" + path || url.pathname.replace(/^\/\d{1,3}\/items\//, "/items/") === "/items" + path;
}

// Walk the bounded bencode envelope, treating byte strings (including piece
// data) as opaque. Never resolve trackers, web seeds or file paths.
type Value = number | Buffer | Value[] | Map<string, Value>;

export function decodeTorrent(bytes: Buffer) {
  if (!bytes.length || bytes.length > maxBytes || bytes[0] !== 100) throw Error("Invalid torrent");
  let cursor = 0, values = 0;
  let info: Buffer | undefined;
  function invalid(): never { throw Error("Invalid torrent metadata"); }

  function decimal(delimiter: number) {
    const start = cursor;
    while (bytes[cursor] >= 48 && bytes[cursor] <= 57 && cursor - start < 16) cursor++;
    if (cursor === start || bytes[cursor] !== delimiter || cursor > start + 1 && bytes[start] === 48) invalid();
    const number = Number(bytes.toString("ascii", start, cursor));
    if (!Number.isSafeInteger(number)) invalid();
    cursor++;
    return number;
  }

  function string() {
    const length = decimal(58); // :
    const start = cursor;
    cursor += length;
    if (cursor > bytes.length) invalid();
    return bytes.subarray(start, cursor);
  }

  function read(depth: number): Value {
    if (++values > 80_000 || depth > 24 || cursor >= bytes.length) invalid();
    const tag = bytes[cursor];
    if (tag >= 48 && tag <= 57) return string();
    cursor++;
    if (tag === 105) { // i
      const negative = bytes[cursor] === 45;
      if (negative) cursor++;
      const integer = decimal(101);
      if (negative && !integer) invalid();
      return negative ? -integer : integer;
    }
    if (tag === 108) { // l
      const list: Value[] = [];
      while (bytes[cursor] !== 101) list.push(read(depth + 1));
      cursor++;
      return list;
    }
    if (tag !== 100) invalid(); // d
    const dict = new Map<string, Value>();
    while (bytes[cursor] !== 101) {
      const key = string().toString("latin1");
      if (dict.has(key)) invalid();
      const start = cursor;
      dict.set(key, read(depth + 1));
      // Hash the original wire encoding, including every unknown info key.
      if (!depth && key === "info") info = bytes.subarray(start, cursor);
    }
    cursor++;
    return dict;
  }

  const root = read(0);
  if (cursor !== bytes.length || !(root instanceof Map)) invalid();
  return { root, info };
}

export function isTorrentMetadata(bytes: Buffer) {
  try {
    const { root } = decodeTorrent(bytes);
    const info = root.get("info");
    if (!(info instanceof Map)) return false;
    const name = info.get("name"), pieces = info.get("pieces"), block = info.get("piece length");
    if (!Buffer.isBuffer(name) || !name.length || !Buffer.isBuffer(pieces) || !pieces.length || pieces.length % 20
        || typeof block !== "number" || block <= 0) return false;
    const files = info.get("files"), length = info.get("length");
    if (!files) return typeof length === "number" && length > 0;
    return length === undefined && Array.isArray(files) && files.length > 0 && files.every(file => {
      if (!(file instanceof Map)) return false;
      const size = file.get("length"), path = file.get("path");
      return typeof size === "number" && size >= 0 && Array.isArray(path) && path.length > 0
        && path.every(part => Buffer.isBuffer(part) && part.length > 0);
    });
  } catch { return false; }
}

export async function readTorrent(response: Response, expected: number | null) {
  const size = Number(response.headers.get("content-length"));
  const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (response.status !== 200 || !response.body || size > maxBytes ||
      mime && !["application/x-bittorrent", "application/bittorrent", "application/octet-stream"].includes(mime)) {
    await response.body?.cancel();
    if (size > maxBytes) throw new TorrentTooLarge();
    throw Error("Torrent unavailable");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) throw new TorrentTooLarge();
      chunks.push(value);
    }
  } finally { await reader.cancel(); }
  const bytes = Buffer.concat(chunks, total);
  if ((expected !== null && total !== expected) || !isTorrentMetadata(bytes)) throw Error("Invalid torrent");
  return bytes;
}

export async function downloadArchiveTorrent(item: Entry, signal: AbortSignal, fetcher: typeof fetch = fetch) {
  const { id, downloadUrl, size } = item;
  if (!validArchiveId(id) || downloadUrl !== `https://archive.org/download/${id}/${id}_archive.torrent`) {
    throw Error("Invalid archive item");
  }
  if (size !== null && size > maxBytes) throw new TorrentTooLarge();
  let url = new URL(downloadUrl);
  for (let hop = 0; hop <= 3; hop++) {
    if (!allowedLocation(url, id)) throw Error("Invalid torrent location");
    const response = await fetcher(url, {
      signal, redirect: "manual", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
      headers: { Accept: "application/x-bittorrent, application/octet-stream", "Accept-Encoding": "identity" },
    });
    if (!redirects.has(response.status)) return readTorrent(response, size);
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (!location) break;
    url = new URL(location, url);
  }
  throw Error("Archive redirect failed");
}

import { createHash, timingSafeEqual } from "node:crypto";
import { constants } from "node:fs";
import { link, lstat, open, statfs, unlink, type FileHandle } from "node:fs/promises";
import path from "node:path";
import { importedMusicTrack } from "./music";

const MAX_CHUNK = 768 * 1024;
const MAX_SIZE = 32 * 1024 * 1024;
const MAX_ACTIVE = 8;
const HASH = /^[0-9a-f]{64}$/;
const SAFE_OPEN = (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
const headers = { "Cache-Control": "private, no-store" };
const reject = (status: number) => new Response(null, { status, headers });
const progress = (offset: number, done: boolean, status = 200) =>
  Response.json({ offset, done }, { status, headers });

// The operator provisions these directories locally. Never derive a directory
// from a request or create/enable the receiver through an HTTP request.
const data = path.join(process.cwd(), "data");
const root = path.join(data, ".melodify-ingest");
const incoming = path.join(root, "incoming");
const ready = path.join(root, "ready");
const isPrivate = (mode: number) => process.platform === "win32" || (mode & 0o077) === 0;

async function privateDirectory(folder: string) {
  const info = await lstat(folder);
  return info.isDirectory() && isPrivate(info.mode);
}

async function privateFile(file: string, writable = false) {
  const info = await lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (!info) return null;
  if (!info.isFile() || !isPrivate(info.mode) || info.nlink !== 1) throw Error("Unsafe staging file");
  const handle = await open(file, SAFE_OPEN | (writable ? constants.O_RDWR | constants.O_APPEND : constants.O_RDONLY));
  try {
    const actual = await handle.stat();
    if (actual.dev !== info.dev || actual.ino !== info.ino || actual.nlink !== 1 || !actual.isFile() ||
        !isPrivate(actual.mode)) throw Error("Changed staging file");
    return handle;
  } catch (error) {
    await handle.close();
    throw error;
  }
}

async function authorized(request: Request) {
  const host = request.headers.get("host")?.toLowerCase() ?? "";
  if (host !== "sarvnema.ir" && host !== "sarvnema.zambeel.ir" &&
      !(process.env.NODE_ENV !== "production" && /^localhost(?::\d{1,5})?$/.test(host))) return false;
  if (request.headers.has("origin") || request.headers.has("sec-fetch-site")) return false;
  const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token || !(await lstat(data)).isDirectory() || !(await privateDirectory(root))) return false;
  const file = await privateFile(path.join(root, "activation.json"));
  if (!file) return false;
  try {
    const buffer = Buffer.alloc(1024);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    if (bytesRead === buffer.length) return false;
    const { sha256, expiresAt } = JSON.parse(buffer.toString("utf8", 0, bytesRead));
    const now = Date.now();
    return Number.isSafeInteger(expiresAt) && expiresAt > now && expiresAt <= now + 86_400_000 &&
      typeof sha256 === "string" && HASH.test(sha256) &&
      timingSafeEqual(createHash("sha256").update(token, "ascii").digest(), Buffer.from(sha256, "hex"));
  } finally { await file.close(); }
}

const decimal = (value: string | null) => value && /^(0|[1-9]\d{0,7})$/.test(value) ? Number(value) : NaN;

async function readChunk(request: Request) {
  const length = request.headers.get("content-length");
  const limit = length === null ? MAX_CHUNK : decimal(length);
  if (!request.body || !limit) return reject(400);
  if (limit > MAX_CHUNK) return reject(413);
  const reader = request.body.getReader();
  const chunk = Buffer.allocUnsafe(limit);
  let offset = 0, expired = false;
  const timer = setTimeout(() => { expired = true; void reader.cancel().catch(() => {}); }, 90_000);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > limit) return reject(413);
      chunk.set(value, offset);
      offset += value.byteLength;
    }
    if (expired || request.signal.aborted || !offset || (length !== null && offset !== limit)) return reject(400);
    return chunk.subarray(0, offset);
  } finally {
    clearTimeout(timer);
    void reader.cancel().catch(() => {});
  }
}

// Skip an optional ID3v2 tag and require an MPEG Layer III frame header.
async function validMp3(file: FileHandle, size: number, digest: string) {
  const buffer = Buffer.allocUnsafe(64 * 1024);
  if ((await file.read(buffer, 0, 10, 0)).bytesRead !== 10) return false;
  if (buffer.toString("latin1", 0, 3) === "ID3") {
    const tag = buffer.subarray(6, 10);
    if (buffer[3] < 2 || buffer[3] > 4 || tag.some(byte => byte >= 128)) return false;
    const footer = buffer[3] === 4 && (buffer[5] & 16) ? 10 : 0;
    const start = 10 + tag.reduce((total, byte) => total * 128 + byte, 0) + footer;
    if (start + 4 > size || (await file.read(buffer, 0, 4, start)).bytesRead !== 4) return false;
  }
  if (buffer[0] !== 255 || (buffer[1] & 0xe6) !== 0xe2 || (buffer[1] & 0x18) === 8 ||
      (buffer[2] & 12) === 12 || !(buffer[2] >> 4) || buffer[2] >> 4 === 15) return false;
  const hash = createHash("sha256");
  for (let position = 0; position < size;) {
    const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, size - position), position);
    if (!bytesRead) return false;
    hash.update(buffer.subarray(0, bytesRead));
    position += bytesRead;
  }
  return hash.digest("hex") === digest;
}

async function stage(id: string, offset: number, size: number, digest: string, chunk: Buffer) {
  if (!await privateDirectory(incoming) || !await privateDirectory(ready)) return reject(404);
  const partial = path.join(incoming, id + ".part"), final = path.join(ready, id + ".mp3");
  const completed = await privateFile(final);
  if (completed) {
    try {
      const stored = (await completed.stat()).size;
      return stored === size && await validMp3(completed, size, digest) ? progress(size, true) : reject(409);
    } finally { await completed.close(); }
  }
  let file = await privateFile(partial, true);
  let valid = false;
  try {
    const stored = file ? (await file.stat()).size : 0;
    if (stored > size) return reject(409);
    if (stored < size) {
      if (offset !== stored) return progress(stored, false);
      if (stored + chunk.length > size) return reject(413);
      const { bavail, bsize } = await statfs(incoming);
      // Keep the 10 GiB media worker minimum plus a GiB for queued writes.
      if (bavail * bsize < 11 * 1024 ** 3 + MAX_ACTIVE * MAX_CHUNK) return reject(507);
      file ??= await open(partial, SAFE_OPEN | constants.O_CREAT | constants.O_EXCL | constants.O_RDWR | constants.O_APPEND, 0o600);
      await file.writeFile(chunk);
      if (stored + chunk.length < size) return progress(stored + chunk.length, false);
    }
    if (!file) return reject(409);
    const actual = await file.stat(), entry = await lstat(partial);
    if (actual.size !== size || actual.nlink !== 1 || actual.dev !== entry.dev || actual.ino !== entry.ino) return reject(409);
    valid = await validMp3(file, size, digest);
    if (valid) await file.sync();
  } finally { await file?.close(); }
  // Linking is atomic and fails if a previously completed file already exists.
  if (valid) await link(partial, final);
  await unlink(partial);
  return valid ? progress(size, true) : progress(0, false, 409);
}

let active = 0;
const queues = new Map<string, Promise<void>>();

export async function receiveMelodifyChunk(request: Request) {
  if (!await authorized(request).catch(() => false)) return reject(404);
  if (request.headers.get("content-type")?.toLowerCase() !== "application/octet-stream" ||
      request.headers.has("content-encoding")) return reject(415);
  const id = request.headers.get("x-track-id") ?? "";
  const size = decimal(request.headers.get("x-size")), offset = decimal(request.headers.get("x-offset"));
  const digest = request.headers.get("x-file-sha256") ?? "";
  if (!/^melodify-[1-9]\d{0,11}$/.test(id) || !HASH.test(digest) ||
      !(size >= 16 * 1024 && size <= MAX_SIZE && offset >= 0 && offset <= size)) return reject(400);
  if (active >= MAX_ACTIVE) return reject(429);
  active++;
  try {
    const track = await importedMusicTrack(id);
    if (!track?.sources.some(source => source.provider === "melodify" && source.kind === "stream" && source.basePath)) return reject(404);
    const chunk = await readChunk(request);
    if (chunk instanceof Response) return chunk;
    const previous = queues.get(id) ?? Promise.resolve();
    const result = previous.then(async () => {
      if (!await authorized(request).catch(() => false)) return reject(404);
      return stage(id, offset, size, digest, chunk);
    });
    const tail = result.then(() => {}, () => {});
    queues.set(id, tail);
    try { return await result; }
    finally { if (queues.get(id) === tail) queues.delete(id); }
  } catch { return reject(500); }
  finally { active--; }
}

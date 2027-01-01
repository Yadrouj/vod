import { createHash, randomBytes } from "node:crypto";
import { createSocket } from "node:dgram";
import { Resolver } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { connect, isIPv4 } from "node:net";
import type { Duplex } from "node:stream";
import { publicIPv4 } from "../scripts/telegram-file-delivery.mjs";
import { decodeTorrent } from "./torrent-download";
import { parseTorrentLink } from "./torrent-links";

type Range = {
  infoHash: Buffer; pieces: Buffer; pieceLength: number; total: number;
  firstPiece: number; lastPiece: number; trackers: string[]; signal: AbortSignal;
};

// Exact announce URLs only. No private tracker credentials, arbitrary paths,
// DNS-selected private hosts, redirects, peer exchange or DHT.
const allowed = new Set([
  "http://bt1.archive.org:6969/announce", "http://bt2.archive.org:6969/announce",
  "http://torrent.ubuntu.com:6969/announce", "http://bttracker.debian.org:6969/announce",
  "http://tracker.archlinux.org:6969/announce",
  "https://tracker.gbitt.info/announce", "https://tracker.gbitt.info:443/announce",
  "https://tracker.tamersunion.org/announce", "https://tracker.tamersunion.org:443/announce",
  "udp://tracker.opentrackr.org:1337/announce", "udp://open.stealth.si:80/announce",
  "udp://tracker.torrent.eu.org:451/announce", "udp://exodus.desync.com:6969/announce",
  "udp://tracker.openbittorrent.com:80/announce", "udp://tracker.openbittorrent.com:6969/announce",
]);
const block = 16_384;
const protocol = Buffer.from("\x13BitTorrent protocol");
const isPublic = (ip: string) => isIPv4(ip) && publicIPv4(ip);
export function supportsTracker(value: string): boolean { return allowed.has(value); }
function invalid(): never { throw new Error("invalid_peer_response"); }

function deadline(parent: AbortSignal, ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: AbortSignal.any([parent, controller.signal]), clear: () => clearTimeout(timer) };
}

async function addresses(hostname: string, signal: AbortSignal) {
  const resolver = new Resolver({ tries: 1, timeout: 3000 });
  const stop = () => resolver.cancel();
  signal.throwIfAborted();
  signal.addEventListener("abort", stop, { once: true });
  try { return await resolver.resolve4(hostname); }
  finally { signal.removeEventListener("abort", stop); }
}

async function httpAnnounce(url: URL, ip: string, signal: AbortSignal) {
  const response = await new Promise<http.IncomingMessage>((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    client.get(url, { agent: false, signal, family: 4, lookup: (_name, _opts, done) => done(null, ip, 4) },
      resolve).on("error", reject);
  });
  if (response.statusCode !== 200 || Number(response.headers["content-length"]) > 16_384) {
    response.destroy();
    invalid();
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of response) {
    length += chunk.length;
    if (length > 16_384) invalid();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

type Datagram = {
  on(event: "error", callback: () => void): void;
  on(event: "message", callback: (response: Buffer) => void): void;
  connect(port: number, ip: string, ready: () => void): void;
  send(bytes: Buffer, callback: (error: Error | null) => void): void;
  close(): void;
};

function udpSession(ip: string, port: number, signal: AbortSignal, socket: Datagram) {
  let closed = false, started = false;
  let pending: { resolve: (value: Buffer) => void; reject: (error: Error) => void } | undefined;
  function close() {
    if (closed) return;
    closed = true;
    signal.removeEventListener("abort", close);
    pending?.reject(new Error("tracker_unavailable"));
    pending = undefined;
    try { socket.close(); } catch { /* May have failed before binding. */ }
  }
  // Keep the error handler attached through shutdown. ICMP errors can also
  // arrive between transactions or after a timeout has canceled the send.
  socket.on("error", close);
  socket.on("message", bytes => { pending?.resolve(bytes); pending = undefined; });
  signal.addEventListener("abort", close, { once: true });
  return {
    exchange(bytes: Buffer) {
      return new Promise<Buffer>((resolve, reject) => {
        signal.throwIfAborted();
        if (closed || pending) invalid();
        pending = { resolve, reject };
        const send = () => {
          if (closed) return;
          try { socket.send(bytes, error => { if (error) close(); }); } catch { close(); }
        };
        if (started) send();
        else {
          started = true;
          // Connected UDP only receives responses from this tracker.
          try { socket.connect(port, ip, send); } catch { close(); }
        }
      });
    },
    close,
  };
}

const network = {
  addresses, httpAnnounce, datagram: (): Datagram => createSocket("udp4"),
  dial: (host: string, port: number): Duplex => connect({ host, port, family: 4 }).setNoDelay(),
};

// BEP 15. No port is opened or advertised for incoming peers.
type Announcement = Pick<Range, "infoHash" | "total" | "signal" | "trackers">;
async function udpAnnounce(session: ReturnType<typeof udpSession>, input: Announcement, peerId: Buffer) {
  async function exchange(request: Buffer, action: number, minimum: number) {
    request.writeUInt32BE(action, 8);
    randomBytes(4).copy(request, 12);
    const reply = await session.exchange(request);
    if (reply.length < minimum || reply.readUInt32BE(0) !== action ||
        reply.readUInt32BE(4) !== request.readUInt32BE(12)) invalid();
    return reply;
  }
  try {
    const hello = Buffer.alloc(16);
    hello.writeBigUInt64BE(BigInt("0x41727101980"));
    const connection = await exchange(hello, 0, 16);
    const announce = Buffer.alloc(98);
    connection.copy(announce, 0, 8, 16);
    input.infoHash.copy(announce, 16);
    peerId.copy(announce, 36);
    announce.writeBigUInt64BE(BigInt(input.total), 64);
    announce.writeUInt32BE(2, 80); // started
    randomBytes(4).copy(announce, 88);
    announce.writeUInt32BE(32, 92);
    return (await exchange(announce, 1, 20)).subarray(20);
  } finally { session.close(); }
}

async function announce(tracker: string, input: Announcement, peerId: Buffer, io: typeof network) {
  const limit = deadline(input.signal, 6000);
  try { return await contactTracker(new URL(tracker), input, peerId, io, limit.signal); }
  finally { limit.clear(); }
}

async function contactTracker(url: URL, input: Announcement, peerId: Buffer, io: typeof network, signal: AbortSignal) {
  const ips = await io.addresses(url.hostname, signal);
  signal.throwIfAborted();
  if (!ips.length || !ips.every(isPublic)) invalid();
  if (url.protocol === "udp:") return udpAnnounce(udpSession(ips[0], Number(url.port), signal, io.datagram()), input, peerId);

  const escape = (bytes: Buffer) => bytes.toString("hex").replace(/../g, "%$&");
  url.search = "info_hash=" + escape(input.infoHash) + "&peer_id=" + escape(peerId)
    + "&uploaded=0&downloaded=0&port=0&compact=1&numwant=32&event=started&left=" + input.total;
  const { root } = decodeTorrent(await io.httpAnnounce(url, ips[0], signal));
  const peers = root.get("peers");
  if (root.has("failure reason") || !Buffer.isBuffer(peers)) invalid();
  return peers;
}

// TCP frames can be split across reads or coalesced. Read only the requested
// bytes and retain at most one socket chunk while waiting for the consumer.
function reader(socket: Duplex) {
  const chunks = socket[Symbol.asyncIterator]();
  let rest: Buffer = Buffer.alloc(0);
  return async (length: number) => {
    const bytes = Buffer.allocUnsafe(length);
    let offset = 0;
    while (offset < length) {
      if (!rest.length) {
        const chunk = await chunks.next();
        if (chunk.done) invalid();
        rest = chunk.value;
      }
      const used = rest.copy(bytes, offset, 0, length - offset);
      offset += used;
      rest = rest.subarray(used);
    }
    return bytes;
  };
}

// BEP 3. Stay choked in the upload direction. The only outgoing messages
// after the handshake are interested and up to eight outstanding requests.
async function* receive(socket: Duplex, input: Range, peerId: Buffer, first: number) {
  const stop = () => socket.destroy();
  const idle = setTimeout(stop, 12_000);
  input.signal.addEventListener("abort", stop, { once: true });
  try {
    const read = reader(socket);
    socket.write(Buffer.concat([protocol, Buffer.alloc(8), input.infoHash, peerId]));
    const hello = await read(68);
    if (!hello.subarray(0, 20).equals(protocol) || !hello.subarray(28, 48).equals(input.infoHash)
        || hello.subarray(48).equals(peerId)) invalid();
    socket.write(Buffer.from([0, 0, 0, 1, 2]));
    let unchoked = false, controls = 512;
    const bitfieldLength = Math.ceil(input.pieces.length / 160);
    let bitfield: Buffer | undefined;
    for (let index = first; index <= input.lastPiece; index++) {
      const size = Math.min(input.pieceLength, input.total - index * input.pieceLength);
      const piece = Buffer.allocUnsafe(size);
      const pending = new Map<number, number>();
      let next = 0, remaining = size;
      while (remaining > 0) {
        input.signal.throwIfAborted();
        if (bitfield && !(bitfield[index >> 3] & (128 >> (index & 7)))) invalid();
        while (unchoked && next < size && pending.size < 8) {
          const length = Math.min(size - next, block);
          const request = Buffer.alloc(17);
          request.writeUInt32BE(13);
          request[4] = 6;
          request.writeUInt32BE(index, 5);
          request.writeUInt32BE(next, 9);
          request.writeUInt32BE(length, 13);
          socket.write(request);
          pending.set(next, length);
          next += length;
        }
        const length = (await read(4)).readUInt32BE();
        if (length > Math.max(9 + block, 1 + bitfieldLength)) invalid();
        const message = await read(length);
        if (message[0] !== 7) {
          if (--controls < 0) invalid();
          if (length === 0) continue;
          if (message[0] === 0 && length === 1 && !pending.size) unchoked = false;
          else if (message[0] === 1 && length === 1) unchoked = true;
          else if (message[0] === 5 && length === 1 + bitfieldLength && !bitfield) bitfield = message.subarray(1);
          else if (message[0] === 4 && length === 5) {
            const have = message.readUInt32BE(1);
            if (have >= input.pieces.length / 20) invalid();
            if (bitfield) bitfield[have >> 3] |= 128 >> (have & 7);
          } else if (length !== 1 || (message[0] !== 2 && message[0] !== 3)) invalid();
          continue;
        }
        if (length <= 9 || message.readUInt32BE(1) !== index) invalid();
        const offset = message.readUInt32BE(5);
        if (pending.get(offset) !== length - 9) invalid();
        pending.delete(offset);
        message.copy(piece, offset, 9);
        remaining -= length - 9;
        idle.refresh();
      }
      if (!createHash("sha1").update(piece).digest().equals(input.pieces.subarray(index * 20, index * 20 + 20))) invalid();
      yield piece;
    }
  } finally {
    clearTimeout(idle);
    input.signal.removeEventListener("abort", stop);
    socket.destroy();
  }
}

/** Contiguous, inclusive v1 piece range. Never expose unverified bytes. */
export async function* peerPieces(input: Range, io = network): AsyncGenerator<Buffer> {
  const { infoHash, pieces, pieceLength, total, firstPiece, lastPiece } = input;
  input.signal.throwIfAborted();
  if (![pieceLength, total, firstPiece, lastPiece].every(Number.isSafeInteger) ||
      pieceLength < 1 || pieceLength > 8 * 1024 * 1024 || total < 1 ||
      infoHash.length !== 20 || pieces.length > 4 * 1024 * 1024 || pieces.length !== Math.ceil(total / pieceLength) * 20 ||
      firstPiece < 0 || lastPiece < firstPiece || lastPiece >= pieces.length / 20 ||
      Math.min(total, (lastPiece + 1) * pieceLength) - firstPiece * pieceLength > 2_020_000_000 ||
      (lastPiece + 1 - firstPiece) * Math.ceil(pieceLength / block) > 130_000) throw Error("invalid_peer_range");

  const limit = deadline(input.signal, 15 * 60_000);
  try { yield* download({ ...input, signal: limit.signal }, io); }
  finally { limit.clear(); }
}

async function discover(range: Announcement, peerId: Buffer, io: typeof network) {
  const { signal } = range;
  const trackers = [...new Set(range.trackers.slice(0, 128).filter(supportsTracker))].slice(0, 4);
  const replies = await Promise.allSettled(trackers.map(url => announce(url, range, peerId, io)));
  signal.throwIfAborted();
  const peers = new Map<string, number>();
  for (const reply of replies) {
    if (reply.status !== "fulfilled" || reply.value.length % 6) continue;
    const bytes = reply.value;
    for (let at = 0; at < Math.min(bytes.length, 6 * 64) && peers.size < 8; at += 6) {
      const ip = bytes.subarray(at, at + 4).join(".");
      const port = bytes.readUInt16BE(at + 4);
      if (isPublic(ip) && port >= 1024) peers.set(ip, port);
    }
  }
  return peers;
}

async function* download(range: Range, io: typeof network) {
  const { signal, firstPiece, lastPiece } = range;
  const peerId = Buffer.concat([Buffer.from("-SN0100-"), randomBytes(12)]);
  const peers = await discover(range, peerId, io);
  let index = firstPiece;
  for (const [ip, port] of peers) {
    signal.throwIfAborted();
    try {
      for await (const piece of receive(io.dial(ip, port), range, peerId, index)) {
        signal.throwIfAborted();
        index++;
        yield piece;
      }
      if (index > lastPiece) return;
    } catch { signal.throwIfAborted(); }
  }
  throw Error("peers_unavailable");
}

// Only the confirmed public info hash goes to these trackers. Never use tr,
// ws, xs, peer addresses or other network destinations from an imported URI.
const magnetTrackers = [
  "udp://tracker.opentrackr.org:1337/announce", "udp://tracker.torrent.eu.org:451/announce",
  "https://tracker.gbitt.info/announce", "https://tracker.tamersunion.org/announce",
];

function v1Hash(value: string) {
  if (value.length === 40) return Buffer.from(value, "hex");
  const bytes: number[] = [];
  let bits = 0, word = 0;
  for (const digit of value) {
    word = word << 5 | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(digit);
    bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((word >>> bits) & 255); }
  }
  return Buffer.from(bytes);
}

// BEP 10 extension negotiation and BEP 9 metadata exchange. Request only
// metadata here. The user must still pick a file and authorize the transfer.
async function receiveMetadata(socket: Duplex, hash: Buffer, peerId: Buffer, signal: AbortSignal) {
  const stop = () => socket.destroy();
  signal.addEventListener("abort", stop, { once: true });
  const read = reader(socket);
  function send(id: number, dictionary: string) {
    const frame = Buffer.alloc(6);
    frame.writeUInt32BE(2 + dictionary.length);
    frame[4] = 20;
    frame[5] = id;
    socket.write(Buffer.concat([frame, Buffer.from(dictionary)]));
  }
  let ignored = 32;
  async function extension(id: number) {
    for (;;) {
      const length = (await read(4)).readUInt32BE();
      if (length > 32_768) invalid();
      const frame = await read(length);
      if (frame[0] === 20 && frame[1] === id) return frame.subarray(2);
      if (--ignored < 0) invalid();
    }
  }
  try {
    signal.throwIfAborted();
    const reserved = Buffer.alloc(8);
    reserved[5] = 16;
    socket.write(Buffer.concat([protocol, reserved, hash, peerId]));
    const hello = await read(68);
    if (!hello.subarray(0, 20).equals(protocol) || !(hello[25] & 16) ||
        !hello.subarray(28, 48).equals(hash) || hello.subarray(48).equals(peerId)) invalid();
    send(0, "d1:md11:ut_metadatai1eee");
    const { root } = decodeTorrent(await extension(0));
    const map = root.get("m"), size = root.get("metadata_size");
    const code = map instanceof Map ? map.get("ut_metadata") : undefined;
    if (typeof code !== "number" || code < 1 || code > 255 ||
        typeof size !== "number" || size <= 0 || size > 4 * 1024 * 1024 - 1024) invalid();
    const info = Buffer.alloc(size);
    for (let offset = 0, index = 0; offset < size; offset += block, index++) {
      send(code, "d8:msg_typei0e5:piecei" + index + "ee");
      const message = await extension(1);
      const headerLength: number = message.length - Math.min(block, size - offset);
      if (headerLength < 2 || headerLength > 1024) invalid();
      const header: ReadonlyMap<string, unknown> = decodeTorrent(message.subarray(0, headerLength)).root;
      if (header.get("msg_type") !== 1 || header.get("piece") !== index || header.get("total_size") !== size) invalid();
      message.copy(info, offset, headerLength);
    }
    if (!createHash("sha1").update(info).digest().equals(hash)) invalid();
    // Reject trailing data before wrapping a peer-supplied dictionary.
    decodeTorrent(info);
    return info;
  } finally {
    signal.removeEventListener("abort", stop);
    socket.destroy();
  }
}

export async function magnetMetadata(uri: string, signal: AbortSignal, io = network) {
  const parsed = parseTorrentLink(uri);
  if (parsed?.kind !== "magnet" || parsed.url !== uri) throw Error("invalid");
  const topics = new URL(uri).searchParams.getAll("xt");
  const v1 = topics.find(topic => topic.startsWith("urn:btih:"));
  if (!v1) throw Error("invalid");
  const v2 = topics.find(topic => topic.startsWith("urn:btmh:1220"));
  const infoHash = v1Hash(v1.slice(9));
  const peerId = Buffer.concat([Buffer.from("-SN0100-"), randomBytes(12)]);
  const peers = await discover({ trackers: magnetTrackers, infoHash, total: 1, signal }, peerId, io);
  for (const [ip, port] of peers) {
    signal.throwIfAborted();
    const attempt = deadline(signal, 5500);
    try {
      const info = await receiveMetadata(io.dial(ip, port), infoHash, peerId, attempt.signal);
      if (v2 && createHash("sha256").update(info).digest("hex") !== v2.slice(13)) invalid();
      const list = magnetTrackers.map(url => "l" + url.length + ":" + url + "e").join("");
      return Buffer.concat([Buffer.from("d13:announce-listl" + list + "e4:info"), info, Buffer.from("e")]);
    } catch { signal.throwIfAborted(); }
    finally { attempt.clear(); }
  }
  throw Error("no_metadata");
}

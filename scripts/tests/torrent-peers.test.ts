import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { Duplex } from "node:stream";
import test from "node:test";
import { magnetMetadata, peerPieces, supportsTracker } from "../../lib/torrent-peers";
import { parsePayload } from "../../lib/torrent-payload";

type Transport = NonNullable<Parameters<typeof peerPieces>[1]>;
const archive = "http://bt1.archive.org:6969/announce";
const udp = "udp://tracker.opentrackr.org:1337/announce";
const pieceLength = 32_768;
const parts = [Buffer.alloc(pieceLength, 1), Buffer.alloc(pieceLength, 2), Buffer.from("short final piece")];
const input = {
  infoHash: Buffer.alloc(20, 33), total: 2 * pieceLength + parts[2].length, pieceLength,
  pieces: Buffer.concat(parts.map(p => createHash("sha1").update(p).digest())),
  firstPiece: 1, lastPiece: 2, trackers: [archive], signal: new AbortController().signal,
};
const compact = Buffer.from([8, 8, 8, 8, 0x1a, 0xe1]);
const envelope = (bytes: Buffer) => Buffer.concat([Buffer.from("d5:peers" + bytes.length + ":"), bytes, Buffer.from("e")]);
const offline: Transport = {
  addresses: async () => ["9.9.9.9"],
  httpAnnounce: async () => envelope(compact),
  datagram() { throw Error("Unexpected tracker"); },
  dial() { throw Error("Unexpected connection"); },
};

test("magnet lookup verifies the original multi-block metadata and never requests a file", async () => {
  const info = Buffer.concat([Buffer.from("d6:lengthi25e4:name8:test.txt12:piece lengthi16384e6:pieces20:"),
    Buffer.alloc(20, 17), Buffer.from("7:padding16500:"), Buffer.alloc(16500, 32), Buffer.from("e")]);
  const hash = createHash("sha1").update(info).digest("hex");
  const magnet = "magnet:?xt=urn:btih:" + hash;
  const hybrid = magnet + "&xt=urn:btmh:1220" + createHash("sha256").update(info).digest("hex");
  const message = (id: number, header: string, part = Buffer.alloc(0)) => {
    const frame = Buffer.from([0, 0, 0, 0, 20, id]);
    frame.writeUInt32BE(2 + header.length + part.length);
    return Buffer.concat([frame, Buffer.from(header), part]);
  };
  let corrupt = false, dials = 0;
  const io = { ...offline, dial() {
    dials++;
    return new Duplex({
      read() {},
      write(bytes: Buffer, _, done) {
        if (bytes.length === 68) {
          assert.equal(bytes[25], 16);
          this.push(Buffer.concat([bytes.subarray(0, 48), Buffer.alloc(20, 42)]));
        } else if (bytes[5] === 0) {
          this.push(message(0, "d1:md11:ut_metadatai7ee13:metadata_sizei" + info.length + "ee"));
        } else {
          assert.deepEqual([...bytes.subarray(4, 6)], [20, 7]);
          const index = Number(bytes.toString().match(/piecei(\d+)ee$/)?.[1]);
          const data = Buffer.from(info.subarray(index * 16384, (index + 1) * 16384));
          if (corrupt && index === 1) data[0] ^= 1;
          const reply = message(1, "d8:msg_typei1e5:piecei" + index + "e10:total_sizei" + info.length + "ee", data);
          this.push(reply.subarray(0, 3)); this.push(reply.subarray(3));
        }
        done();
      },
    });
  } };
  await assert.rejects(magnetMetadata(magnet + "&tr=http://localhost/", input.signal, io), /invalid/);
  await assert.rejects(magnetMetadata("magnet:?xt=urn:btmh:1220" + "a".repeat(64), input.signal, io), /invalid/);
  assert.equal(dials, 0);
  const result = parsePayload(await magnetMetadata(hybrid, input.signal, io));
  assert.equal(result.files[0].name, "test.txt");
  assert.equal(result.infoHash.toString("hex"), hash);
  assert.ok(result.trackers.length && result.trackers.every(supportsTracker));
  await assert.rejects(magnetMetadata(magnet + "&xt=urn:btmh:1220" + "a".repeat(64), input.signal, io), /no_metadata/);
  corrupt = true;
  await assert.rejects(magnetMetadata(magnet, input.signal, io), /no_metadata/);
});

// Only in-memory streams. Delay and split the handshake, then reply to
// pipelined requests in reverse order to exercise the block accounting.
function syntheticPeer(corruptIndex = -1) {
  const writes: Buffer[] = [], pending: Buffer[] = [];
  const socket = new Duplex({
    read() {},
    write(msg: Buffer, _encoding, done) {
      writes.push(msg);
      if (msg.length === 68) {
        const reply = Buffer.concat([msg.subarray(0, 48), Buffer.alloc(20, 123),
          Buffer.from([0, 0, 0, 2, 5, 224, 0, 0, 0, 1, 1])]);
        this.push(reply.subarray(0, 8));
        setImmediate(() => this.push(reply.subarray(8)));
      } else if (msg[4] === 6) {
        const index = msg.readUInt32BE(5), offset = msg.readUInt32BE(9), size = msg.readUInt32BE(13);
        const bytes = Buffer.alloc(13 + size);
        bytes.writeUInt32BE(9 + size);
        bytes[4] = 7;
        msg.copy(bytes, 5, 5, 13);
        parts[index].copy(bytes, 13, offset, offset + size);
        if (index === corruptIndex) bytes[13] ^= 1;
        pending.unshift(bytes);
        if (offset + size === parts[index].length) this.push(Buffer.concat(pending.splice(0)));
      }
      done();
    },
  });
  return { socket, writes };
}

test("exact tracker matching, pinned public IPv4 and ordered verified pieces only", async () => {
  const fixture = syntheticPeer(), hosts: string[] = [], dials: string[] = [];
  const inspected: URL[] = [];
  const result = await Array.fromAsync(peerPieces({
    ...input, trackers: ["https://127.0.0.1/announce", archive + "?passkey=x", archive, archive,
      "http://bt1.archive.org.evil.invalid:6969/announce", "http://bt2.archive.org:6969/announce"],
  }, {
    ...offline,
    addresses: async host => {
      hosts.push(host);
      return host.startsWith("bt2") ? ["9.9.9.9", "10.0.0.3"] : ["9.9.9.9"];
    },
    httpAnnounce: async (url, ip) => {
      inspected.push(url);
      if (ip !== "9.9.9.9") throw Error("Unexpected tracker IP");
      return envelope(Buffer.concat([Buffer.from([127, 0, 0, 1, 80, 80, 169, 254, 1, 2, 25, 30,
        172, 16, 0, 1, 25, 30, 8, 8, 4, 4, 0, 80]), compact]));
    },
    dial(ip, port) { dials.push(ip + ":" + port); return fixture.socket; },
  }));
  assert.deepEqual(result, parts.slice(1));
  assert.deepEqual(hosts, ["bt1.archive.org", "bt2.archive.org"]);
  assert.equal(inspected.length, 1);
  assert.equal(inspected[0].searchParams.get("info_hash"), "!".repeat(20));
  assert.equal(inspected[0].searchParams.get("port"), "0");
  assert.equal(inspected[0].searchParams.get("left"), String(input.total));
  assert.deepEqual(dials, ["8.8.8.8:6881"]);
  assert.equal(fixture.socket.destroyed, true);
  const [hello, ...messages] = fixture.writes;
  assert.equal(hello.toString("ascii", 0, 20), "\x13BitTorrent protocol");
  assert.deepEqual(hello.subarray(28, 48), input.infoHash);
  assert.deepEqual(messages.map(msg => msg[4]), [2, 6, 6, 6]);
  assert.deepEqual(messages.slice(1).map(msg => [msg.readUInt32BE(5), msg.readUInt32BE(9), msg.readUInt32BE(13)]),
    [[1, 0, 16384], [1, 16384, 16384], [2, 0, parts[2].length]]);
});

test("UDP connect and announce use paired transactions and release the session", async () => {
  assert.ok(supportsTracker(udp) && supportsTracker(archive));
  assert.ok(!supportsTracker(udp + "?passkey=x") && !supportsTracker(archive + "/"));
  for (const mismatch of [true, false]) {
    let closed = false, calls = 0, dials = 0;
    const stream = peerPieces({ ...input, trackers: [udp] }, {
      ...offline,
      datagram() {
        return new class extends EventEmitter {
          connect(port: number, ip: string, ready: () => void) {
            if (ip !== "9.9.9.9" || port !== 1337) throw Error("Unexpected UDP destination");
            ready();
          }
          send(packet: Buffer, done: (error: Error | null) => void) {
            done(null);
            const action = calls++;
            assert.equal(packet.readUInt32BE(8), action);
            const header = Buffer.from(packet.subarray(8, 16));
            if (!action) {
              assert.equal(packet.readBigUInt64BE(), BigInt("0x41727101980"));
              this.emit("message", Buffer.concat([header, Buffer.alloc(8, 42)]));
              return;
            }
            assert.deepEqual(packet.subarray(0, 8), Buffer.alloc(8, 42));
            assert.deepEqual(packet.subarray(16, 36), input.infoHash);
            assert.equal(packet.readBigUInt64BE(64), BigInt(input.total));
            assert.equal(packet.readUInt16BE(96), 0);
            if (mismatch) header[7] ^= 1;
            this.emit("message", Buffer.concat([header, Buffer.alloc(12), compact]));
          }
          close() { closed = true; }
        };
      },
      dial() { dials++; return syntheticPeer().socket; },
    });
    if (mismatch) await assert.rejects(Array.fromAsync(stream), /peers_unavailable/);
    else assert.deepEqual(await Array.fromAsync(stream), parts.slice(1));
    assert.equal(dials, mismatch ? 0 : 1);
    assert.equal(calls, 2);
    assert.equal(closed, true);
  }
});

test("UDP connect, send, ICMP and abort failures close once and absorb late errors", async () => {
  for (const mode of ["connect", "send", "refused", "abort"]) {
    let closes = 0;
    const controller = new AbortController();
    const datagram = new class extends EventEmitter {
      connect(_port: number, _ip: string, ready: () => void) {
        if (mode === "connect") queueMicrotask(() => this.emit("error", Error("connect")));
        else ready();
      }
      send(_bytes: Buffer, done: (error: Error | null) => void) {
        if (mode === "abort") controller.abort();
        else if (mode === "send") done(Error("write"));
        else queueMicrotask(() => this.emit("error", Error("refused")));
      }
      close() { closes++; }
    };
    const stream = peerPieces({ ...input, trackers: [udp], signal: controller.signal }, {
      ...offline, datagram: () => datagram,
    });
    await assert.rejects(stream.next(), mode === "abort" ? { name: "AbortError" } : /peers_unavailable/);
    datagram.emit("error", Error("late error"));
    assert.equal(closes, 1);
  }
});

test("a corrupt final piece resumes at the same index on a fresh peer with no duplicate bytes", async () => {
  const bad = syntheticPeer(2), good = syntheticPeer();
  const result = await Array.fromAsync(peerPieces(input, {
    ...offline,
    httpAnnounce: async () => envelope(Buffer.concat([compact, Buffer.from([8, 8, 4, 4, 20, 20])])),
    dial(ip) { return ip === "8.8.8.8" ? bad.socket : good.socket; },
  }));
  assert.deepEqual(result, parts.slice(1));
  assert.deepEqual(good.writes.filter(b => b[4] === 6).map(b => b.readUInt32BE(5)), [2]);
  assert.ok(bad.socket.destroyed && good.socket.destroyed);
});

test("wrong handshake, short or unsolicited blocks, oversized frames and control floods fail closed", async () => {
  for (const response of [Buffer.alloc(0), Buffer.from([0xff, 0xff, 0xff, 0xff]), Buffer.alloc(4 * 513),
    Buffer.from([0, 0, 0, 1, 1, 0, 0, 0, 10, 7, 0, 0, 0, 1, 0, 0, 0, 0, 42]),
    Buffer.from([0, 0, 0, 1, 1, 0, 0, 0, 10, 7, 0, 0, 0, 1, 0, 0, 0, 5, 42])]) {
    const socket = new Duplex({
      read() {},
      write(bytes, _encoding, done) {
        if (bytes.length === 68) {
          const handshake = Buffer.from(bytes);
          handshake[48] ^= 1;
          if (!response.length) handshake[28] ^= 1;
          this.push(Buffer.concat([handshake, response]));
        }
        done();
      },
    });
    await assert.rejects(peerPieces(input, { ...offline, dial: () => socket }).next(), /peers_unavailable/);
    assert.ok(socket.destroyed);
  }
});

test("invalid ranges and disallowed trackers make no network calls", async () => {
  let requests = 0;
  const io = { ...offline, addresses: async () => { requests++; return []; } };
  for (const bad of [{ pieceLength: 0 }, { lastPiece: 3 }, { firstPiece: -1 }, { firstPiece: 1.5 },
    { infoHash: Buffer.alloc(21) }, { pieces: input.pieces.subarray(0, 59) },
    { pieceLength: 8388608, total: 8388608 * 300, pieces: Buffer.alloc(20 * 300), lastPiece: 299 }]) {
    await assert.rejects(peerPieces({ ...input, ...bad }, io).next(), /invalid_peer_range/);
  }
  await assert.rejects(peerPieces({ ...input, trackers: [archive + "#fragment", "udp://127.0.0.1:80/announce"] }, io).next());
  assert.equal(requests, 0);
});

test("aborting a stalled handshake or stopping after one piece releases the socket", async () => {
  const controller = new AbortController();
  const stalled = new Duplex({ read() {}, write(_, _encoding, done) { setImmediate(() => controller.abort()); done(); } });
  await assert.rejects(peerPieces({ ...input, signal: controller.signal }, { ...offline, dial: () => stalled }).next(),
    { name: "AbortError" });
  assert.ok(stalled.destroyed);
  const fixture = syntheticPeer();
  for await (const part of peerPieces(input, { ...offline, dial: () => fixture.socket })) {
    assert.deepEqual(part, parts[1]);
    break;
  }
  assert.ok(fixture.socket.destroyed);
});

import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const hash = (input: string | Buffer) => createHash("sha256").update(input).digest("hex");
const token = randomBytes(32).toString("hex");
const id = "melodify-2326";
const bytes = Buffer.alloc(20000);
bytes.set([73, 68, 51, 4, 0, 0, 0, 0, 0, 0, 0xff, 0xfb, 0x90, 0]);
const request = (body: Buffer | ReadableStream, offset = 0, overrides: Record<string, string> = {}) =>
  new Request("https://sarvnema.ir/api/admin/melodify-ingest", {
    method: "POST", duplex: "half", body,
    headers: {
      Host: "sarvnema.ir", Authorization: "Bearer " + token, "Content-Type": "application/octet-stream",
      "X-Track-Id": id, "X-Size": String(bytes.length), "X-Offset": String(offset),
      "X-File-SHA256": hash(bytes), ...overrides,
    },
  } as RequestInit);

test("private resumable Melodify staging", async t => {
  const cwd = process.cwd();
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "sarvnema-ingest-"));
  t.after(async () => {
    process.chdir(cwd);
    await fs.rm(tmp, { recursive: true, force: true });
  });
  process.chdir(tmp);
  let spaceGiB = 20;
  t.mock.method(fs, "statfs", async () => ({ bavail: spaceGiB * 1024 ** 3, bsize: 1 }));
  const folder = path.join(tmp, "data", ".melodify-ingest");
  const incoming = path.join(folder, "incoming"), ready = path.join(folder, "ready");
  const activation = path.join(folder, "activation.json");
  const partial = path.join(incoming, id + ".part"), final = path.join(ready, id + ".mp3");
  const activate = (expiresAt = Date.now() + 300_000) =>
    fs.writeFile(activation, JSON.stringify({ sha256: hash(token), expiresAt }), { mode: 0o600 });
  const { POST } = await import("../../app/api/admin/melodify-ingest/route");
  const post = (...args: Parameters<typeof request>) => POST(request(...args));

  await t.test("disabled without a private, valid activation and a matching non-browser request", async () => {
    assert.equal((await post(bytes)).status, 404);
    await fs.mkdir(incoming, { recursive: true, mode: 0o700 });
    await fs.mkdir(ready, { mode: 0o700 });
    assert.equal((await post(bytes)).status, 404);
    for (const date of [Date.now() - 1, Date.now() + 86_500_000]) {
      await activate(date);
      assert.equal((await post(bytes)).status, 404);
    }
    await activate();
    for (const [key, value] of [
      ["Authorization", "Bearer " + "0".repeat(64)], ["Host", "sarvnema.ir.example.org"],
      ["Origin", "https://sarvnema.ir"], ["Sec-Fetch-Site", "same-origin"],
    ]) assert.equal((await post(bytes, 0, { [key]: value })).status, 404);
    assert.deepEqual(await fs.readdir(incoming), []);
  });

  // A single imported track is sufficient. The large scraped index is absent.
  await fs.mkdir("public/data", { recursive: true });
  const source = { kind: "stream", provider: "melodify", basePath: "fixture.mp3", url: "/local.mp3" };
  await fs.writeFile("public/data/melodify-library.json", JSON.stringify({
    tracks: [{ id, idAliases: ["melodify-2"], kind: "track", sources: [source] }],
    artists: [], categories: [], updatedAt: "",
  }));
  await t.test("catalogue, body and storage bounds are checked before writing", async () => {
    for (const [key, value] of [
      ["X-Track-Id", "../" + id], ["X-Track-Id", "indian-abc"], ["X-Size", "16383"],
      ["X-Size", "33554433"], ["X-Offset", "2e2"], ["X-Offset", "-1"], ["X-File-SHA256", "ABC"],
    ]) assert.equal((await post(bytes, 0, { [key]: value })).status, 400);
    assert.equal((await post(bytes, 0, { "X-Track-Id": "melodify-2" })).status, 404);
    assert.equal((await post(bytes, 0, { "Content-Type": "text/plain" })).status, 415);
    assert.equal((await post(bytes, 0, { "Content-Length": "786433" })).status, 413);
    const oversized = new ReadableStream({ start(controller) {
      controller.enqueue(Buffer.alloc(768 * 1024)); controller.enqueue(Buffer.alloc(1)); controller.close();
    } });
    assert.equal((await post(oversized, 0, { "X-Size": "900000" })).status, 413);
    spaceGiB = 11;
    assert.equal((await post(bytes)).status, 507);
    spaceGiB = 20;
    assert.deepEqual(await fs.readdir(incoming), []);
  });

  await t.test("at most eight in-flight requests and revocation stops buffered uploads", { timeout: 10_000 }, async () => {
    const readers: ReadableStreamDefaultController[] = [];
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const uploads = Array.from({ length: 8 }, () => post(new ReadableStream({
      pull(controller) {
        readers.push(controller);
        if (readers.length === 8) release();
      },
    }, { highWaterMark: 0 })));
    await waiting;
    assert.equal((await post(bytes)).status, 429);
    await fs.unlink(activation);
    for (const reader of readers) { reader.enqueue(bytes); reader.close(); }
    for (const response of await Promise.all(uploads)) assert.equal(response.status, 404);
    assert.deepEqual(await fs.readdir(incoming), []);
    await activate();
  });

  await t.test("bad digest and invalid frame reset partials without publishing", async () => {
    const bad = Buffer.alloc(bytes.length);
    bad.write("ID3");
    for (const [body, digest] of [[bad, hash(bad)], [bytes, hash(bad)]] as const) {
      const response = await post(body, 0, { "X-File-SHA256": digest });
      assert.equal(response.status, 409);
      assert.deepEqual(await response.json(), { offset: 0, done: false });
      assert.deepEqual(await fs.readdir(ready), []);
      assert.deepEqual(await fs.readdir(incoming), []);
    }
  });

  await t.test("refuse redirected folders and hard-linked partials", async () => {
    const outside = path.join(tmp, "outside");
    await fs.mkdir(outside, { mode: 0o700 });
    await fs.rmdir(incoming);
    await fs.symlink(outside, incoming, process.platform === "win32" ? "junction" : "dir");
    assert.equal((await post(bytes)).status, 404);
    assert.deepEqual(await fs.readdir(outside), []);
    await fs.unlink(incoming);
    await fs.mkdir(incoming, { mode: 0o700 });
    const original = path.join(outside, "do-not-change");
    await fs.writeFile(original, "protected", { mode: 0o600 });
    await fs.link(original, partial);
    assert.equal((await post(bytes, 9)).ok, false);
    assert.equal(await fs.readFile(original, "utf8"), "protected");
    await fs.unlink(partial);
  });

  await t.test("exact offsets resume safely and completed retries never overwrite", async () => {
    assert.deepEqual(await (await post(bytes.subarray(99), 99)).json(), { offset: 0, done: false });
    const first = bytes.subarray(0, 8192), second = bytes.subarray(8192);
    const retries = await Promise.all([post(first), post(first), post(first)]);
    for (const response of retries) assert.deepEqual(await response.json(), { offset: first.length, done: false });
    assert.deepEqual(await fs.readFile(partial), first);
    assert.deepEqual(await fs.readdir(ready), []);
    const completed = await post(second, first.length, { Host: "sarvnema.zambeel.ir" });
    assert.equal(completed.status, 200);
    assert.deepEqual(await completed.json(), { offset: bytes.length, done: true });
    assert.deepEqual(await fs.readdir(incoming), []);
    assert.deepEqual(await (await post(second, first.length)).json(), { offset: bytes.length, done: true });
    assert.equal((await post(bytes, 0, { "X-File-SHA256": "0".repeat(64) })).status, 409);
    assert.deepEqual(await fs.readFile(final), bytes);
    if (process.platform !== "win32") assert.equal((await fs.stat(final)).mode & 0o777, 0o600);
  });
});

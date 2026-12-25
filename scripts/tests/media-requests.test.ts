import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { POST } from "../../app/api/media-requests/route";
import { PATCH } from "../../app/api/admin/media-requests/route";
import { ADMIN_COOKIE, createAdminSession } from "../../lib/admin-auth";
import { APP_WEB_ORIGIN, SITE_ORIGIN } from "../../lib/app-origin";
import { listMediaRequests, parseMediaRequest, saveMediaRequest } from "../../lib/media-requests";

const sample = {
  kind: "series", title: "  خانه به دوش  ", location: "شبکه سه، ایران",
  sourceUrl: "https://example.org/title/۱۲", details: "قسمت دوم", website: "",
};
const endpoint = "http://0.0.0.0:3000/api/media-requests";
function submit(body: unknown, headers: Record<string, string> = {}) {
  return POST(new Request(endpoint, {
    method: "POST", headers: { origin: APP_WEB_ORIGIN, "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  }));
}

function update(id: string, status: string, cookie: string, origin = APP_WEB_ORIGIN) {
  return PATCH(new Request(APP_WEB_ORIGIN + "/api/admin/media-requests", {
    method: "PATCH", headers: { cookie, origin, "content-type": "application/json" },
    body: JSON.stringify({ id, status }),
  }));
}

async function withTestInbox(run: (directory: string) => Promise<void>) {
  const prevDir = process.env.MEDIA_REQUESTS_DIR;
  const prevSecret = process.env.SARVNEMA_ADMIN_TOKEN;
  const directory = mkdtempSync(path.join(tmpdir(), "sarvnema-media-requests-"));
  process.env.MEDIA_REQUESTS_DIR = directory;
  process.env.SARVNEMA_ADMIN_TOKEN = "temporary-local-test-only";
  try { await run(directory); }
  finally {
    if (prevDir === undefined) delete process.env.MEDIA_REQUESTS_DIR;
    else process.env.MEDIA_REQUESTS_DIR = prevDir;
    if (prevSecret === undefined) delete process.env.SARVNEMA_ADMIN_TOKEN;
    else process.env.SARVNEMA_ADMIN_TOKEN = prevSecret;
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith("sarvnema-media-requests-"));
    rmSync(directory, { recursive: true, force: true });
  }
}

test("requests accept bilingual hints and reject blank titles, spam, bad URLs and oversized fields", () => {
  for (const kind of ["film", "series", "music"]) {
    assert.deepEqual(parseMediaRequest({ kind, title: " X " }), { kind, title: "X", location: "", sourceUrl: "", details: "" });
  }
  assert.equal(parseMediaRequest(sample)?.title, "خانه به دوش");
  for (const invalid of [
    { kind: "other" }, { title: "   " }, { title: "\u200c" }, { title: "a".repeat(161) },
    { location: 1 }, { location: "a".repeat(181) }, { details: "x".repeat(601) },
    { website: "spam" }, { status: "resolved" }, { sourceUrl: null },
  ]) assert.equal(parseMediaRequest({ ...sample, ...invalid }), null);
  for (const sourceUrl of [
    "not a link", "javascript:alert(1)", "file:///tmp/test", "data:text/html,hi",
    "https://user:pass@example.org", "http:example.org", "https://example.org/\\path",
    "https://example.org/a b", "http://example.org/" + "x".repeat(600),
  ]) assert.equal(parseMediaRequest({ ...sample, sourceUrl }), null);
});

test("retries preserve one private reference and only an authorized admin may change the review state", () => withTestInbox(async () => {
  const response = await submit(sample);
  assert.match(response.headers.get("cache-control")!, /no-store/);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.match(result.id, /^[a-f0-9]{12}$/);
  assert.deepEqual(result, { ok: true, id: result.id });
  const cookie = ADMIN_COOKIE + "=" + createAdminSession();
  assert.equal((await update(result.id, "reviewed", "")).status, 401);
  assert.equal((await update(result.id, "reviewed", cookie, "https://elsewhere.invalid")).status, 401);
  assert.equal((await update(result.id, "invalid", cookie)).status, 400);
  assert.equal((await update("0123456789ab", "resolved", cookie)).status, 404);
  const rows = listMediaRequests("new");
  assert.equal(rows.items[0].title, "خانه به دوش");
  assert.equal(rows.items[0].sourceUrl, sample.sourceUrl);
  assert.equal(rows.items[0].location, sample.location);
  assert.equal(rows.items[0].details, sample.details);
  assert.equal((await update(result.id, "reviewed", cookie)).status, 200);
  assert.deepEqual(await (await submit(sample, { origin: SITE_ORIGIN })).json(), result);
  assert.deepEqual(listMediaRequests("reviewed").counts, { new: 0, reviewed: 1, resolved: 0 });
  assert.equal((await update(result.id, "resolved", cookie)).status, 200);
  assert.equal(listMediaRequests("resolved").items[0].id, result.id);
  assert.equal((await update(result.id, "new", cookie)).status, 200);
  assert.equal(listMediaRequests("new").items.length, 1);
}));

test("newest first with pagination and separate source hints", () => withTestInbox(async () => {
  const input = parseMediaRequest(sample)!;
  const ids = Array.from({ length: 26 }, (_, n) => saveMediaRequest({ ...input, location: "Platform " + n }));
  assert.equal(listMediaRequests("new").items.length, 25);
  assert.equal(listMediaRequests("new", 0).items[0].id, ids[25]);
  assert.equal(listMediaRequests("new", 20).items[0].id, ids[0]);
  assert.equal(listMediaRequests("new", 2).counts.new, 26);
}));

test("origin, content type, actual body size, spam and rate protections apply before saving", () => withTestInbox(async () => {
  assert.equal((await submit(sample, { origin: "https://other.zambeel.ir" })).status, 403);
  assert.equal((await submit(sample, { origin: "" })).status, 403);
  assert.equal((await submit(sample, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await submit(sample, { "content-type": "text/plain" })).status, 415);
  assert.equal((await submit("x".repeat(11_000))).status, 413);
  for (let i = 0; i < 12; i++) {
    assert.equal((await submit({ ...sample, website: "hello" }, { "x-real-ip": "192.0.2.1" })).status, 400);
  }
  const response = await submit(sample, { "x-real-ip": "192.0.2.1" });
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get("retry-after")) > 0);
  assert.equal(listMediaRequests("new").items.length, 0);
}));

test("storage failure never reports success or exposes private payloads", () => withTestInbox(async directory => {
  writeFileSync(path.join(directory, "inbox.sqlite"), "not a database");
  const response = await submit(sample);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "storage_unavailable" });
}));

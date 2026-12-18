import { mkdir, readFile, rename, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DOCUMENTARY_SOURCES, documentaryTitleUrl } from "../lib/documentary-sources.mjs";
import { plainText, decodeHtmlEntities } from "./moviesho-source-lib.mjs";
import { robotsAllowed } from "./public-vod-sources.mjs";

export function parseDocumentaryListing(html, source) {
  const titles = new Map();
  for (const heading of html.matchAll(/<h([23])\b[^>]*>([\s\S]*?)<\/h\1>/gi)) {
    const match = /<a\b[^>]*\shref\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/i.exec(heading[2]);
    if (!match) continue;
    const url = documentaryTitleUrl(decodeHtmlEntities(match[2]), source.url);
    const clean = plainText(match[3]).replace(/^(?:دانلود|تماشای(?: آنلاین)?)\s+(?:(?:فیلم|سریال|مستند)\s+)?/, "")
      .replace(/\s+(?:رایگان\s+)?(?:با\s+(?:زیرنویس|دوبله)|دوبله فارسی|زیرنویس فارسی|رایگان)(?:\s.*|$)/u, "").trim();
    if (!url || clean.length < 4 || clean.length > 180 || titles.has(url)) continue;
    const year = Number(/\b((?:19|20)\d{2})\b/u.exec(clean)?.[1]) || null;
    titles.set(url, { url, title: clean, year });
    if (titles.size >= 24) break;
  }
  return [...titles.values()];
}

async function readText(url, deadline, fetcher) {
  if (Date.now() >= deadline) throw new Error("Refresh budget reached");
  const response = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(Math.min(12_000, deadline - Date.now())),
    headers: { "User-Agent": "SarvNemaCatalogBot/1.0 (+https://sarvnema.ir)" } });
  if (response.status === 404) return null;
  if (!response.ok) { await response.body?.cancel(); throw new Error("HTTP " + response.status); }
  if (!/^(?:text\/|application\/xhtml\+xml)/i.test(response.headers.get("content-type") || "")) {
    await response.body?.cancel(); throw new Error("Unexpected response type");
  }
  const reader = response.body.getReader(), chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 2_000_000) throw new Error("Listing exceeds size limit");
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return Buffer.concat(chunks).toString("utf8");
}

export async function refreshDocumentaries(previous = {}, fetcher = fetch, deadline = Date.now() + 90_000) {
  return Object.fromEntries(await Promise.all(DOCUMENTARY_SOURCES.map(async source => {
    const checkedAt = new Date().toISOString();
    const old = previous[source.id] || { importedAt: null, items: [] };
    try {
      const robots = await readText(new URL("/robots.txt", source.url), deadline, fetcher);
      if (robots !== null && !robotsAllowed(robots, source.url)) throw new Error("robots.txt disallows this listing");
      const html = await readText(source.url, deadline, fetcher);
      if (!html || /verifying that you are not a robot|<title>\s*(?:just a moment|redirecting)/i.test(html)) throw new Error("Listing unavailable or protected");
      const items = parseDocumentaryListing(html, source);
      if (!items.length) throw new Error("No title links recognized");
      return [source.id, { checkedAt, importedAt: checkedAt, status: "updated", items }];
    } catch (error) {
      return [source.id, { ...old, checkedAt, status: "unavailable", reason: error.message }];
    }
  })));
}

async function main() {
  const file = process.argv.includes("--bundle")
    ? path.resolve("lib/data/documentary-listings.json")
    : path.resolve(process.env.VOD_DATA_DIR || "public/data", "documentary-listings.json");
  const previous = await readFile(file, "utf8").then(JSON.parse).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return {};
  });
  const data = await refreshDocumentaries(previous, fetch, Math.min(Date.now() + 90_000, Number(process.env.MAINTENANCE_DEADLINE) || Infinity));
  const summary = {};
  for (const [id, result] of Object.entries(data)) summary[id] = { status: result.status, titles: result.items.length, reason: result.reason };
  console.log(JSON.stringify(summary, null, 2));
  if (!Object.values(data).some(result => result.status === "updated")) throw new Error("No documentary source updated; previous listings preserved");
  await mkdir(path.dirname(file), {recursive: true});
  const tmp = file + "." + process.pid + ".tmp";
  try { await writeFile(tmp, JSON.stringify(data, null, 2) + "\n"); await rename(tmp, file); }
  finally { await unlink(tmp).catch(() => {}); }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

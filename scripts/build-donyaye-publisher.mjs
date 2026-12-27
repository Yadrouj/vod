import { readFile, stat } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { deliveryCandidate, publisherIndex, validPublisherIndex } from "../lib/donyaye-publisher.mjs";
import { DONYAYE_ARCHIVE_URL, DONYAYE_CURRENT_HOST_RE, donyayeLinkKey } from "../lib/donyaye-link-updates.mjs";
import { contentRestriction } from "../lib/content-restrictions.mjs";
import { parseArchive } from "./scrape-vod-archive.mjs";
import { writeJsonAtomic } from "./atomic-json.mjs";
import { probeDonyayeMedia } from "./donyaye-link-health.mjs";

// The Dec 23 archive on the new domain still lists the previous generation.
// Check each shard independently, using only movie files in the publisher
// listing. A probe proves transport for that shard, not every file on it.
function deliverySamples(index) {
  if (!validPublisherIndex(index)) throw Error("Unexpected publisher index");
  const hosts = new Map();
  for (const [key, row] of Object.entries(index.entries)) {
    if (!Array.isArray(row) || !/^\/DonyayeSerial\/movies?\d*\/.*\.(?:mkv|mp4)$/i.test(key)) continue;
    const [id, value] = row;
    const url = deliveryCandidate(value);
    if (!url || !/^tt\d{5,12}$/.test(id) || !key.includes("/" + id + "/") || donyayeLinkKey(url) !== key) continue;
    const host = new URL(url).hostname;
    const samples = hosts.get(host) || [];
    if (samples.length >= 3 && id !== "tt3707104") continue;
    if (contentRestriction(id) || contentRestriction(url) || /\b(?:concert|music|soundtrack)\b/i.test(key)) continue;
    if (id === "tt3707104") samples.unshift(url);
    else samples.push(url);
    hosts.set(host, samples.slice(0, 3));
  }
  if (hosts.size !== 8) throw Error("Incomplete delivery host list. Keeping previous index.");
  return hosts;
}

export async function verifyPublisherDeliveries(index, probe = probeDonyayeMedia) {
  const hosts = deliverySamples(index);
  const verified = new Set();
  const missing = new Set();
  const queue = [...hosts];
  const worker = async () => {
    while (queue.length) {
      const [host, samples] = queue.shift();
      for (const url of samples) {
        const result = await probe(url, { requireRange: true, timeoutMs: 8000 });
        if (result.state === "verified" && result.finalUrl === url) {
          verified.add(host);
          break;
        }
        if (result.state === "missing") missing.add(url);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  const failed = [...hosts.keys()].filter(host => !verified.has(host));
  if (failed.length) throw Error("Delivery checks failed for " + failed.join(", ") + ". Keeping previous index.");
  const entries = Object.create(null);
  let migrated = 0;
  for (const [key, row] of Object.entries(index.entries)) {
    entries[key] = row;
    if (!Array.isArray(row)) continue;
    const candidate = deliveryCandidate(row[1]);
    if (!candidate || candidate === row[1] || missing.has(candidate)) continue;
    const parsed = new URL(candidate);
    if (!DONYAYE_CURRENT_HOST_RE.test(parsed.hostname) || !verified.has(parsed.hostname)) continue;
    const path = parsed.pathname.slice(parsed.pathname.indexOf("/DonyayeSerial/")).replace(/\/+$/, "");
    if (decodeURI(path).normalize("NFC") !== key) continue;
    entries[key] = [row[0], candidate];
    migrated++;
  }
  return { ...index, entries, deliveryCheck: {
    checkedAt: new Date().toISOString(), hosts: [...verified].sort(), migrated, missingSamples: missing.size,
  } };
}

async function main() {
  const input = process.argv[2];
  if (!input) throw Error("Expected an archive snapshot or --refresh-index");
  const target = process.argv[3] || "data/donyaye-publisher.json";
  const refresh = input === "--refresh-index";
  const status = () => stat(target).catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  const prior = await status();
  let index;
  if (refresh) {
    index = JSON.parse(await readFile(target, "utf8"));
  } else {
    const source = input.endsWith(".html") ? {
      sourceUrl: DONYAYE_ARCHIVE_URL, scrapedAt: (await stat(input)).mtime.toISOString(),
      items: parseArchive(await readFile(input, "utf8"), DONYAYE_ARCHIVE_URL),
    } : JSON.parse(await readFile(input, "utf8"));
    index = publisherIndex(source);
    if (source.items.length < 22000) throw Error("Incomplete publisher archive. Keeping previous index.");
  }
  if (!validPublisherIndex(index)) throw Error("Unexpected publisher index");
  const entries = Object.values(index.entries).filter(Boolean);
  if (entries.length < 38000 || new Set(entries.map(row => row[0])).size < 22000) {
    throw Error("Incomplete publisher index. Keeping previous index.");
  }
  if (!refresh && process.argv.includes("--offline")) deliverySamples(index);
  else index = await verifyPublisherDeliveries(index);
  const current = await status();
  if (current?.ino !== prior?.ino || current?.size !== prior?.size || current?.mtimeMs !== prior?.mtimeMs) {
    throw Error("Publisher index changed during verification. Keeping newer index.");
  }
  await writeJsonAtomic(target, index);
  console.log(JSON.stringify({ filesAndFolders: entries.length, conflicts: index.conflicts,
    source: index.observedUrl || index.sourceUrl, ...index.deliveryCheck }));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();

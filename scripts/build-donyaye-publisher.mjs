import { readFile, stat } from "node:fs/promises";
import { publisherIndex } from "../lib/donyaye-publisher.mjs";
import { DONYAYE_ARCHIVE_URL } from "../lib/donyaye-link-updates.mjs";
import { parseArchive } from "./scrape-vod-archive.mjs";
import { writeJsonAtomic } from "./atomic-json.mjs";
import { probeDonyayeMedia } from "./donyaye-link-health.mjs";

const input = process.argv[2];
const target = process.argv[3] || "data/donyaye-publisher.json";
const source = input.endsWith(".html") ? {
  sourceUrl:DONYAYE_ARCHIVE_URL, scrapedAt:(await stat(input)).mtime.toISOString(),
  items:parseArchive(await readFile(input,"utf8"), DONYAYE_ARCHIVE_URL),
} : JSON.parse(await readFile(input,"utf8"));
const index = publisherIndex(source);
const entries = Object.values(index.entries).filter(Boolean);
if (entries.length < 38000 || source.items.length < 22000) throw Error('Incomplete publisher archive. Keeping previous index.');
const hosts = new Map();
for (const [, value] of entries) {
  if (!/\.(mkv|mp4)$/i.test(value)) continue;
  const name = new URL(value).hostname;
  const samples = hosts.get(name) || [];
  if (samples.length < 3) samples.push(value);
  hosts.set(name, samples);
}
if (hosts.size < 8) throw Error('Incomplete delivery host list');
if (!process.argv.includes("--offline")) {
  const verified = await Promise.all([...hosts].map(async ([host, urls]) => {
    for (const url of urls) {
      if ((await probeDonyayeMedia(url, {requireRange:true,timeoutMs:6000})).state === "verified") return host;
    }
    return null;
  }));
  if (verified.includes(null)) throw Error('Publisher origin validation failed. Keeping previous index.');
}
await writeJsonAtomic(target,index);
console.log(JSON.stringify({filesAndFolders:entries.length,hosts:hosts.size,conflicts:index.conflicts,source:source.sourceUrl}));

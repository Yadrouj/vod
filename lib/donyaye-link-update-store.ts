import { readFile } from "node:fs/promises";
import path from "node:path";
import bundled from "./data/donyaye-link-updates.json";
import { applyDonyayeLinkUpdates, donyayeLinkKey, mergeDonyayeUpdateSets, resolveDonyayeDownloadUrl } from "./donyaye-link-updates.mjs";
import type { VodItem } from "./types";
import { applyPublisherIndex, publishedDonyayeUrl } from "./donyaye-publisher.mjs";
import { readFileSnapshot, type FileSnapshot } from "./file-snapshot";

const publisherFile = path.join(process.cwd(), "data", "donyaye-publisher.json");
const snapshot: FileSnapshot<unknown> = {};
let retryAt = 0;
async function currentPublisher() {
  if (Date.now() < retryAt) return null;
  try { return await readFileSnapshot(publisherFile, snapshot); }
  catch { retryAt = Date.now() + 30_000; return null; }
}

const file = path.join(process.env.VOD_DATA_DIR || path.join(process.cwd(), "public", "data"), "donyaye-link-updates.json");
let cached = bundled;
let expiresAt = 0;
let refreshing: Promise<typeof bundled> | null = null;

async function loadUpdates() {
  if (Date.now() >= expiresAt) {
    refreshing ??= readFile(file, "utf8")
      .then(text => mergeDonyayeUpdateSets(bundled, JSON.parse(text)) as typeof bundled)
      .catch(() => cached)
      .then(value => { cached = value; expiresAt = Date.now() + 30_000; refreshing = null; return value; });
    await refreshing;
  }
  return cached;
}

export async function applyVerifiedDonyayeLinks(item: VodItem): Promise<VodItem> {
  const [updates, publisher] = await Promise.all([loadUpdates(), currentPublisher()]);
  return applyPublisherIndex(applyDonyayeLinkUpdates(item, updates), publisher, updates) as VodItem;
}

export async function resolveVerifiedDonyayeDownload(url: string): Promise<string | null> {
  if (!donyayeLinkKey(url)) return url;
  const [updates, publisher] = await Promise.all([loadUpdates(), currentPublisher()]);
  const repaired = resolveDonyayeDownloadUrl(url, updates);
  if (!repaired) return null;
  const candidate = publishedDonyayeUrl(repaired, publisher);
  return candidate === repaired ? repaired : resolveDonyayeDownloadUrl(candidate, updates);
}

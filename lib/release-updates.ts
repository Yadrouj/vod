import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { VodCard } from "./types";
import { latestVideoArrivals } from "./current-video-release";
import { contentRestriction } from "./content-restrictions.mjs";
import { sourceLinkExpiry } from "./alternative-source-links.mjs";

export type ReleaseAvailability = "available" | "coming-soon";
export type ReleaseKind = "film" | "series" | "episode";
export type ReleaseChangeType = "new-title" | "new-episode" | "quality-added" | "source-added" | "links-refreshed" | "coming-soon";

export type ReleaseUpdate = {
  id: string;
  eventAt: string;
  status: ReleaseAvailability;
  kind: ReleaseKind;
  title: string;
  baseTitle: string;
  imdbCode: string | null;
  year: number | null;
  releaseDate: string | null;
  season: number | null;
  episode: number | null;
  href: string | null;
  imdbUrl: string | null;
  imageUrl: string | null;
  sourceNames: string[];
  qualities: string[];
  linksCount: number;
  reason: string;
  changeType?: ReleaseChangeType;
  addedQualities?: string[];
};

export type ReleaseUpdatesPayload = {
  generatedAt: string;
  sources: string[];
  bootstrap: boolean;
  summary: {
    catalogTitles: number;
    available: number;
    comingSoon: number;
    newEvents: number;
    imdbCandidates: number;
  };
  items: ReleaseUpdate[];
};

const fallback: ReleaseUpdatesPayload = {
  generatedAt: new Date(0).toISOString(),
  sources: [],
  bootstrap: true,
  summary: { catalogTitles: 0, available: 0, comingSoon: 0, newEvents: 0, imdbCandidates: 0 },
  items: [],
};
const file = path.join(process.cwd(), "public", "data", "vod-updates.json");
let cached: { modifiedAt: number; value: ReleaseUpdatesPayload } | null = null;

export function includeVideoArrivals(snapshot: ReleaseUpdatesPayload, arrivalsBatch = latestVideoArrivals()): ReleaseUpdatesPayload {
  const { observedAt, items } = arrivalsBatch;
  const known = new Set(snapshot.items.filter(row => row.status === "available" && row.changeType === "new-title").map(row => row.imdbCode));
  const arrivals: ReleaseUpdate[] = [];
  for (const item of items) {
    if (known.has(item.imdbCode) || contentRestriction(item)) continue;
    const links = item.links.filter(link => sourceLinkExpiry(link) > Date.now() + 60000);
    const linksCount = item.publisherLinkCount ?? links.length;
    if (!linksCount) continue;
    const title = item.persianTitle || item.title;
    arrivals.push({
      id: `bundle-${item.imdbCode}`, eventAt: observedAt, status: "available",
      kind: /series/i.test(item.type) ? "series" : "film", title, baseTitle: item.title, imdbCode: item.imdbCode,
      year: item.year, releaseDate: item.releaseDate ?? null, season: null, episode: null,
      href: `/${item.imdbCode}`, imdbUrl: item.imdbUrl, imageUrl: item.posterUrl ?? item.backdropUrl ?? null,
      sourceNames: item.publisherLinkCount ? ['familymovie'] : [...new Set(links.flatMap(link => link.sourceProvider ? [link.sourceProvider] : []))],
      qualities: item.qualities, linksCount, reason: "catalog-fresh", changeType: "new-title",
    });
  }
  return {
    ...snapshot,
    generatedAt: Date.parse(snapshot.generatedAt) > Date.parse(observedAt) ? snapshot.generatedAt : observedAt,
    items: [...arrivals, ...snapshot.items],
  };
}

export async function loadReleaseUpdates(): Promise<ReleaseUpdatesPayload> {
  try {
    const info = await stat(file);
    if (cached?.modifiedAt === info.mtimeMs) return cached.value;
    const value = includeVideoArrivals(JSON.parse(await readFile(file, "utf8")) as ReleaseUpdatesPayload);
    cached = { modifiedAt: info.mtimeMs, value };
    return value;
  } catch {
    return cached?.value ?? includeVideoArrivals(fallback);
  }
}

export function selectFreshReleaseUpdates(items: ReleaseUpdate[], limit = 80, now = new Date()) {
  const currentYear = now.getUTCFullYear();
  const recentEventCutoff = now.getTime() - 45 * 24 * 60 * 60 * 1_000;
  const recentReleaseCutoff = now.getTime() - 120 * 24 * 60 * 60 * 1_000;
  const seen = new Set<string>();

  return [...items]
    .sort((left, right) => Number(right.status === "available") - Number(left.status === "available") || Date.parse(right.eventAt) - Date.parse(left.eventAt))
    .filter((item) => {
      const eventTime = Date.parse(item.eventAt);
      if (!Number.isFinite(eventTime) || eventTime < recentEventCutoff || eventTime > now.getTime()) return false;
      if (item.status === "available" && !item.linksCount) return false;
      // A URL/token refresh is maintenance, not new content. Untyped legacy
      // events still need release-date evidence to avoid resurfacing old seeds.
      if (releaseChangeType(item) === "links-refreshed") return false;
      const releaseTime = Date.parse(item.releaseDate ?? "");
      const isCurrentRelease = (item.year ?? 0) >= currentYear
        || (Number.isFinite(releaseTime) && releaseTime >= recentReleaseCutoff);
      if (!item.changeType && item.kind !== "episode" && !isCurrentRelease) return false;
      const key = `${item.imdbCode ?? item.baseTitle}:${item.season ?? 0}:${item.episode ?? 0}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((left, right) => Date.parse(right.eventAt) - Date.parse(left.eventAt))
    .slice(0, limit);
}

export function releaseChangeType(item: ReleaseUpdate): ReleaseChangeType {
  if (item.status === "coming-soon") return "coming-soon";
  if (item.changeType) return item.changeType;
  if (item.kind === "episode") return "new-episode";
  if (item.reason === "catalog-fresh" || /new title found|IMDb discovery is already available/i.test(item.reason)) return "new-title";
  // Old events did not distinguish a new quality from a changed URL.
  return "links-refreshed";
}

export function releaseUpdatesFromCatalog(items: VodCard[], limit = 80, now = new Date()): ReleaseUpdate[] {
  const currentYear = now.getUTCFullYear();
  const recentCutoff = now.getTime() - 45 * 24 * 60 * 60 * 1_000;
  const seen = new Set<string>();

  return [...items]
    .filter((item) => {
      if ((item.year ?? 0) < currentYear || item.linksCount < 1) return false;
      const updatedAt = newestValidDate(item.sourceUpdatedAt, item.catalogUpdatedAt);
      return updatedAt !== null && updatedAt.getTime() >= recentCutoff;
    })
    .sort((left, right) => {
      const rightDate = newestValidDate(right.sourceUpdatedAt, right.catalogUpdatedAt)?.getTime() ?? 0;
      const leftDate = newestValidDate(left.sourceUpdatedAt, left.catalogUpdatedAt)?.getTime() ?? 0;
      return rightDate - leftDate || (right.imdbRating ?? 0) - (left.imdbRating ?? 0);
    })
    .filter((item) => {
      if (seen.has(item.imdbCode)) return false;
      seen.add(item.imdbCode);
      return true;
    })
    .slice(0, limit)
    .map((item) => ({
      id: `catalog-fresh-${item.imdbCode}`,
      eventAt: (newestValidDate(item.sourceUpdatedAt, item.catalogUpdatedAt) ?? now).toISOString(),
      status: "available",
      kind: item.type === "series" ? "series" : "film",
      title: item.title,
      baseTitle: item.title,
      imdbCode: item.imdbCode,
      year: item.year,
      releaseDate: null,
      season: null,
      episode: null,
      href: `/${item.imdbCode}`,
      imdbUrl: `https://www.imdb.com/title/${item.imdbCode}/`,
      imageUrl: item.backdropUrl ?? item.posterUrl,
      sourceNames: item.source ? [item.source] : [],
      qualities: item.qualities,
      linksCount: item.linksCount,
      reason: "catalog-fresh",
    }));
}

function newestValidDate(...values: Array<string | null | undefined>) {
  const timestamps = values
    .map((value) => Date.parse(value ?? ""))
    .filter(Number.isFinite);
  return timestamps.length ? new Date(Math.max(...timestamps)) : null;
}

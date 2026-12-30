import type { VodItem, VodLink } from './types';
import { TtlLruCache } from './runtime-cache';
import { sourceLinkExpiry } from './alternative-source-links.mjs';
import { normalizeDownload, sourceIdentity } from '../scripts/public-vod-sources.mjs';
import familyMoviePages from './data/familymovie-pages.json';

const alternateIds = new Map(Object.entries(familyMoviePages));
type Release = { identity: string; links: VodLink[] };
const cache = new TtlLruCache<string, Release>(200, 5 * 60_000);
const pending = new Map<string, Promise<Release>>();
const failures = new TtlLruCache<string, boolean>(200, 60_000);
let revision = 0;
export const familyMovieReleaseRevision = () => `${revision}:${Math.floor(Date.now() / 300_000)}`;
export function cachedFamilyMovieCount(item: { sourcePageUrl?: string | null }) {
  return item.sourcePageUrl ? cache.get(item.sourcePageUrl)?.links.length : undefined;
}

function publisherPage(item: VodItem): URL | null {
  for (const value of [item.sourcePageUrl, ...(item.curatedSourcePages || [])]) {
    try {
      const page = new URL(value || '');
      if (page.protocol === 'https:' && page.hostname === 'familymovie.tr' && page.pathname === '/' && !page.username && !page.password && !page.port
        && /^[a-zA-Z0-9_-]{1,120}$/.test(page.searchParams.get('movie') || '')) return page;
    } catch { /* Only explicit, trusted publisher pages may refresh a signature. */ }
  }
  // An existing publisher page takes precedence over a newly discovered match.
  const alternate = alternateIds.get(item.imdbCode || item.id);
  return alternate && /^[a-zA-Z0-9_-]{1,120}$/.test(alternate)
    ? new URL(`https://familymovie.tr/?movie=${alternate}`) : null;
}

/** Refresh only this publisher's existing catalogue entries, never user URLs. */
export async function refreshFamilyMovieRelease(item: VodItem): Promise<VodItem> {
  const page = publisherPage(item);
  if (!page) return item;
  const id = page.searchParams.get('movie');
  if (!id || !/^[a-zA-Z0-9_-]{1,120}$/.test(id)) return item;
  // Catalogue normalization may already have removed expired siblings. A single
  // surviving fresh file cannot prove that the whole release is current; rely on
  // the bounded per-publisher-page cache instead of skipping that refresh.
  const fallbackLinks = item.links.filter(link => link.sourceProvider !== 'familymovie' || sourceLinkExpiry(link) > Date.now() + 60_000);
  const fallback = fallbackLinks.length === item.links.length ? item : withReleaseLinks(item, fallbackLinks);
  const key = page.href, original = sourceIdentity(item);
  // The map was built from unique public catalog titles. For that exact ID pair
  // the English display title may differ from the film's original-language title.
  const display = alternateIds.get(item.imdbCode || item.id) === id
    ? sourceIdentity({ title: item.title, year: item.year, type: item.type }) : original;
  const matches = (identity: string) => identity === original || identity === display;
  if (failures.get(key)) return fallback;
  let release = cache.get(key);
  if (release?.links.some(link => sourceLinkExpiry(link) <= Date.now() + 60_000)) { cache.delete(key); release = undefined; }
  if (!release) {
    let request = pending.get(key);
    if (!request) {
      request = (async () => {
        const response = await fetch(`https://familymovie.tr/api/media/single?id=${encodeURIComponent(id)}`, {
          redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12000), headers: { accept: 'application/json' },
        });
        if (!response.ok) throw new Error('Publisher unavailable');
        const detail = await response.json();
        const identity = sourceIdentity(detail);
        if (detail.id !== id || !matches(identity) || !Array.isArray(detail.downloads)) throw new Error('Publisher identity mismatch');
        const fresh = detail.downloads.slice(0, 1000).map((download: unknown) => normalizeDownload(download, { provider: 'familymovie', pageUrl: key, minTtlMs: 2 * 60_000 })).filter(Boolean) as VodLink[];
        const lifetime = Math.min(5 * 60_000, ...fresh.map(link => sourceLinkExpiry(link) - Date.now() - 60_000));
        const result = { identity, links: fresh };
        cache.set(key, result, Math.max(1000, lifetime)); revision++;
        return result;
      })().finally(() => pending.delete(key));
      pending.set(key, request);
    }
    try { release = await request; } catch { failures.set(key, true); return fallback; }
  }
  // A cached or concurrent response must also match the current title.
  if (!matches(release.identity) || !release.links.length) return fallback;
  const existing = item.links.filter(link => link.sourceProvider !== 'familymovie');
  return withReleaseLinks(item, [...release.links, ...existing]);
}

function withReleaseLinks(item: VodItem, links: VodLink[]): VodItem {
  return { ...item, links, groups: [...new Set(links.map(link => link.group))], qualities: [...new Set(links.map(link => link.quality).filter(Boolean))] as string[] };
}

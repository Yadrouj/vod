// Rebuild with: node --import tsx scripts/refresh-familymovie-pages.mjs
// Only publisher IDs are bundled. Signed files are fetched and checked against
// the title identity in familymovie-release.ts when the detail page opens.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { contentRestriction } from '../lib/content-restrictions.mjs';
import { writeJsonAtomic } from './atomic-json.mjs';
import { robotsAllowed, sourceIdentity } from './public-vod-sources.mjs';

const base = 'https://familymovie.tr/';
const publisherId = /^[a-zA-Z0-9_-]{1,120}$/;

export async function listFamilyMoviePages({ fetchImpl = fetch, wait = delay } = {}) {
  const options = () => ({ redirect: 'error', signal: AbortSignal.timeout(30_000),
    headers: { 'User-Agent': 'SarvNemaCatalogBot/1.0 (+https://sarvnema.ir; public catalog links)' } });
  const policy = await fetchImpl(base + 'robots.txt', options());
  if (!policy.ok && policy.status !== 404) throw Error('FamilyMovie robots.txt unavailable');
  const robots = policy.ok ? await policy.text() : '';
  const items = new Map();
  let total;
  do {
    const url = base + 'api/media?limit=100&offset=' + items.size;
    if (!robotsAllowed(robots, url)) throw Error('FamilyMovie disallows listing metadata');
    await wait(1500);
    const response = await fetchImpl(url, options());
    if (!response.ok) throw Error('FamilyMovie listing HTTP ' + response.status);
    const page = await response.json();
    total ??= page.total;
    if (!Number.isSafeInteger(total) || total < 1 || total > 100_000 || total !== page.total ||
        !Array.isArray(page.items) || !page.items.length || page.items.length > 100) throw Error('Invalid FamilyMovie listing');
    for (const { id, title, type, year, imdbId } of page.items) {
      if (!id || items.has(id)) throw Error('Missing or repeated FamilyMovie ID during pagination');
      items.set(id, { id, title, type, year, imdbId });
    }
    if (items.size > total || page.hasMore !== (items.size < total)) throw Error('Incomplete FamilyMovie listing');
  } while (items.size < total);
  return [...items.values()];
}

function byIdentity(rows) {
  const index = new Map();
  for (const row of rows) {
    const key = sourceIdentity(row);
    index.set(key, index.has(key) ? null : row);
  }
  return index;
}

export function matchFamilyMoviePages(cards, summaries) {
  const catalog = byIdentity(cards), publisher = byIdentity(summaries);
  const pages = {};
  const stats = { catalog: cards.length, listed: summaries.length, absent: 0, ambiguous: 0, skipped: 0, primary: 0, alternatives: 0 };
  for (const summary of summaries) {
    const key = sourceIdentity(summary), match = catalog.get(key);
    if (!catalog.has(key)) { stats.absent++; continue; }
    if (!match || !publisher.get(key)) { stats.ambiguous++; continue; }
    const id = match.imdbCode || match.id;
    if (!/^(?:tt\d{5,12}|(?:f2my|moviesho|moviezland|zardfilm|familymovie)-[a-z\d-]{1,100})$/.test(id) ||
        !publisherId.test(summary.id) || !['series', 'movie'].includes(summary.type) ||
        !/^\d{4}$/.test(summary.year) || !summary.title?.trim() || (summary.imdbId && summary.imdbId !== id) ||
        contentRestriction(summary) || contentRestriction(match)) { stats.skipped++; continue; }
    if (match.sourcePageUrl?.startsWith(base + '?movie=')) { stats.primary++; continue; }
    pages[id] = summary.id;
    stats.alternatives++;
  }
  return { pages: Object.fromEntries(Object.entries(pages).sort()), stats };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { loadVodSearchIndex } = await import('../lib/vod-index.ts');
  const [catalog, summaries] = await Promise.all([loadVodSearchIndex(), listFamilyMoviePages()]);
  const { pages, stats } = matchFamilyMoviePages(catalog.items, summaries);
  if (!stats.alternatives) throw Error('No alternate publisher pages found, preserving previous map');
  await writeJsonAtomic('lib/data/familymovie-pages.json', pages);
  console.log(JSON.stringify(stats));
}

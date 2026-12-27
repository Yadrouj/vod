// Look for archived files that were not represented by a current movie or
// season listing. A shard name alone is never proof of a move. Only a listed
// exact filename in the corresponding publisher directory can be promoted.
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { contentRestriction } from '../lib/content-restrictions.mjs';
import { DONYAYE_CURRENT_HOST_RE, DONYAYE_EPISODE, donyayeLinkKey, isLegacyDonyayeEpisode } from '../lib/donyaye-link-updates.mjs';
import { publishedDonyayeUrl, validPublisherIndex } from '../lib/donyaye-publisher.mjs';
import { streamVodArchiveItems } from './vod-json-stream.mjs';
import { publishedChildren } from './expand-donyaye-folders.mjs';
import { writeJsonAtomic } from './atomic-json.mjs';

const DAY = 86400000;

function candidate(url, id, hosts) {
  if (!/^https:\/\/dls[2345679]?\.[^/]+\/(?:dl\d+\/)?DonyayeSerial\/(?:movies?|series)\d*\//.test(url) ||
      /[?#\\]|%(?:00|2f|5c)|\/(?:\.|%2e){1,2}\//i.test(url)) return;
  const key = donyayeLinkKey(url);
  if (!key || /\b(?:concert|music|soundtrack)\b/i.test(key)) return;
  const owners = key.match(/\/tt\d{5,12}(?=\/)/gi) ?? [];
  if (owners.length ? owners.length !== 1 || owners[0] !== '/' + id : !isLegacyDonyayeEpisode(key)) return;
  if (key.startsWith('/DonyayeSerial/series')) {
    const season = key.match(/\/S(\d{1,3})\/[^/]+\/[^/]+$/i);
    const episode = key.split('/').at(-1).match(DONYAYE_EPISODE);
    if (!season || !episode || +season[1] !== +episode[1]) return;
  }
  const target = new URL(url);
  target.hostname = target.hostname.split('.')[0] + '.hospital-fooriapi.icu';
  if (!hosts.has(target.hostname) || donyayeLinkKey(target.href) !== key) return;
  return { id, key, url: target.href, page: new URL('.', target).href };
}

export async function restorePublishedFiles({
  file = 'data/donyaye-publisher.json',
  catalog = join(process.env.VOD_DATA_DIR || 'public/data', 'vod-catalog.json'),
  cache = join(process.env.VOD_SYNC_WORK_DIR || '.media-cache/vod-sync', 'donyaye-files.json'),
  limit = Number(process.env.DONYAYE_FILE_PAGES ?? 180),
  deadline = Math.min(Number(process.env.MAINTENANCE_DEADLINE) || Infinity, Date.now() + (limit > 400 ? 2700000 : 135000)),
  fetchImpl = fetch, wait = sleep,
} = {}) {
  if (!Number.isInteger(limit) || limit < 0 || limit > 6000) throw Error('Invalid file directory limit');
  const initial = await stat(file);
  const index = JSON.parse(await readFile(file, 'utf8'));
  const hosts = new Set(index.deliveryCheck?.hosts?.filter(h => DONYAYE_CURRENT_HOST_RE.test(h)));
  if (!validPublisherIndex(index) || !hosts.size) throw Error('Publisher hosts have not been verified');
  const old = await readFile(cache,'utf8').then(JSON.parse).catch(error => {
    if (error.code === 'ENOENT') return {};
    throw error;
  });
  // The latest publisher data always takes priority over a past supplement.
  for (const key of index.listedFiles || []) delete index.entries[key];
  const pending = new Map();
  const report = { titles:0, ambiguous:0, directories:0, reused:0, requested:0, missingDirectories:0,
    failed:0, throttled:0, added:0, pending:0 };
  const metadata = await streamVodArchiveItems(catalog, item => {
    if (Date.now() >= deadline) throw Error('Scan exceeded file check budget');
    report.titles++;
    const id = item.imdbCode || item.id;
    if (!/^tt\d{5,12}$/.test(id) || contentRestriction(item)) return;
    for (const link of [...(item.links || []), ...(item.f2myExtraLinks || [])]) {
      const u = link.url;
      if (!u?.includes('/DonyayeSerial/') || !donyayeLinkKey(u) || publishedDonyayeUrl(u,index,id) !== u) continue;
      const row = candidate(u,id,hosts);
      if (!row || Object.hasOwn(index.entries,row.key) || Object.hasOwn(index.entries,row.key.slice(0,row.key.lastIndexOf('/'))) || contentRestriction(link)) continue;
      const other = pending.get(row.key);
      if (other === null) continue;
      if (other && (other.id !== id || other.url !== row.url)) {
        pending.set(row.key,null);
        report.ambiguous++;
      } else pending.set(row.key,row);
    }
  });
  if (!report.titles || (metadata.totalTitles != null && report.titles !== Number(metadata.totalTitles))) throw Error('Incomplete catalogue');
  const pages = new Map();
  for (const row of pending.values()) {
    if (!row) continue;
    if (!pages.has(row.page)) pages.set(row.page, []);
    pages.get(row.page).push(row);
  }
  report.directories = pages.size;
  const checked = {};
  const queue = [];
  const now = Date.now();
  for (const [page,rows] of pages) {
    const saved = old.pages?.[page];
    if (Array.isArray(saved?.keys) && saved.at <= now && now - saved.at < (saved.keys.length ? 14 : 2)*DAY) {
      checked[page] = saved;
      report.reused++;
    } else queue.push({ page, rows });
  }
  queue.sort((a,b) => (old.pages?.[a.page]?.at || 0) - (old.pages?.[b.page]?.at || 0));
  const paused = new Set();
  let next=0;
  async function worker() {
    while (next < queue.length && report.requested < limit && Date.now()+2000 < deadline) {
      const {page,rows} = queue[next++];
      const host = new URL(page).hostname;
      if (paused.has(host)) continue;
      report.requested++;
      try {
        const listed = new Set();
        for (const href of await publishedChildren(page,fetchImpl,deadline-1000)) {
          if (/[\/\\?#:]|%(?:00|2f|5c)/i.test(href)) continue;
          const key = donyayeLinkKey(page + href.replaceAll('&amp;','&'));
          if (key) listed.add(key);
        }
        checked[page] = { at:Date.now(), keys:rows.filter(row => listed.has(row.key)).map(row => row.key) };
      } catch (error) {
        if ([404,410].includes(error.status)) {
          report.missingDirectories++;
          checked[page]={ at:Date.now(), keys:[] };
        } else {
          report.failed++;
          if (error.status === 429 || error.status === 403) { paused.add(host); report.throttled++; }
        }
      }
      await wait(300);
    }
  }
  await Promise.all([worker(),worker(),worker()]);
  report.pending = pages.size - Object.keys(checked).length;
  if (report.requested && report.failed === report.requested) throw Error('No publisher directories available');
  index.listedFiles=[];
  for (const [page,observation] of Object.entries(checked)) {
    for (const key of observation.keys) {
      const row=pending.get(key);
      if (!row || row.page !== page || Object.hasOwn(index.entries,key)) continue;
      index.entries[key]=[row.id,row.url];
      index.listedFiles.push(key);
      report.added++;
    }
  }
  const current = await stat(file);
  if (initial.ino !== current.ino || initial.size !== current.size || initial.mtimeMs !== current.mtimeMs) throw Error('Publisher index changed while checking directories');
  await writeJsonAtomic(cache,{version:1,pages:checked});
  await writeJsonAtomic(file,index);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await restorePublishedFiles({ file:process.argv[2] })));
}

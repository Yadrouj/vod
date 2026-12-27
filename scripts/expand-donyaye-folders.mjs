import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { contentRestriction } from '../lib/content-restrictions.mjs';
import { DONYAYE_CURRENT_HOST_RE, DONYAYE_PUBLISHED_URL_RE, DONYAYE_EPISODE, donyayeLinkKey } from '../lib/donyaye-link-updates.mjs';
import { validPublisherIndex } from '../lib/donyaye-publisher.mjs';
import { writeJsonAtomic } from './atomic-json.mjs';
import { streamVodArchiveItems } from './vod-json-stream.mjs';

const MAX_BYTES = 512 * 1024;
const TTL = 14 * 86400000;
const quality = /^[a-z0-9][a-z0-9._-]{0,159}$/i;
const parentOf = key => key.slice(0, key.lastIndexOf('/') + 1);
const leafOf = key => key.slice(key.lastIndexOf('/') + 1);

// A catalog URL may identify a missing quality, but never supplies the host.
// An ambiguous season page cannot establish ownership of any new folders.
function seasonPages(entries) {
  const pages = new Map();
  for (const [key, row] of Object.entries(entries)) {
    if (!/^\/DonyayeSerial\/series\d*\/.+\/S\d{1,3}\/[^/]+$/i.test(key) || !Array.isArray(row)) continue;
    const [id, url] = row;
    if (!/^tt\d{5,12}$/.test(id) || !DONYAYE_PUBLISHED_URL_RE.test(url) || /%(?:00|2f|5c)|[\\?#]/i.test(url)) continue;
    const parent = parentOf(key);
    const owner = parent.match(/\/(tt\d+)\//i)?.[1];
    if ((owner && owner !== id) || contentRestriction(id) || contentRestriction(url)) continue;
    let parsed;
    try {
      parsed = new URL(url);
      if (decodeURI(parsed.pathname.slice(parsed.pathname.indexOf('/DonyayeSerial/'))).normalize('NFC') !== key) continue;
    } catch { continue; }
    const page = new URL('.', parsed).href;
    if (!pages.has(parent)) pages.set(parent, { id, page, wanted: new Set() });
    const previous = pages.get(parent);
    if (previous && (previous.id !== id || previous.page !== page)) pages.set(parent, null);
  }
  return pages;
}

async function findMissing(index, catalog, deadline) {
  const pages = seasonPages(index.entries);
  let count = 0;
  const metadata = await streamVodArchiveItems(catalog, item => {
    if (Date.now() >= deadline) throw new Error('Deadline reached during catalog scan');
    count++;
    const id = item.imdbCode || item.id;
    if (contentRestriction(item)) return;
    for (const link of [...(item.links || []), ...(item.f2myExtraLinks || [])]) {
      const url = link.url;
      if (!url?.includes('/DonyayeSerial/series') || /%(?:00|2f|5c)|[\\?#]/i.test(url)) continue;
      const key = donyayeLinkKey(url);
      if (!key) continue;
      const folder = parentOf(key).slice(0, -1);
      const parent = parentOf(folder);
      const source = pages.get(parent);
      if (!source || Object.hasOwn(index.entries, folder)) continue;
      if (source.id !== id) { pages.set(parent, null); continue; }
      const season = parent.match(/\/S(\d{1,3})\/$/i)?.[1];
      const episode = leafOf(key).match(DONYAYE_EPISODE);
      const name = leafOf(folder);
      if (!source.wanted.has(name) && episode && Number(episode[1]) === Number(season) && quality.test(name) && !contentRestriction(link)) {
        source.wanted.add(name);
      }
    }
  });
  if (!count || (metadata.totalTitles != null && Number(metadata.totalTitles) !== count)) throw new Error('Incomplete catalog');
  return [...pages.values()].filter(row => row?.wanted.size).sort((a, b) => a.page.localeCompare(b.page));
}

export async function publishedChildren(page, fetchImpl, deadline) {
  const response = await fetchImpl(page, {
    redirect: 'manual', signal: AbortSignal.timeout(Math.max(1, Math.min(7000, deadline - Date.now()))),
    headers: { 'user-agent': 'SarvNema-Season-Index/1.0', accept: 'text/html, application/xhtml+xml' },
  });
  if (response.status !== 200 || !response.body || response.redirected ||
      !/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(response.headers.get('content-type') || '') ||
      Number(response.headers.get('content-length')) > MAX_BYTES) {
    await response.body?.cancel();
    throw Object.assign(new Error('Invalid directory response'), { status: response.status });
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new Error('Oversized directory');
    chunks.push(chunk);
  }
  const html = Buffer.concat(chunks).toString('utf8').replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  if (/<base\b/i.test(html)) throw new Error('Unexpected directory base');
  return [...html.matchAll(/<a\b[^<>]*?\shref\s*=\s*(["'])([^"'<>]+)\1/gi)].map(match => match[2]);
}

async function listedFolders(row, fetchImpl, deadline) {
  const found = new Set();
  for (const href of await publishedChildren(row.page, fetchImpl, deadline)) {
    const name = href.slice(0, -1);
    if (href.endsWith('/') && row.wanted.has(name)) found.add(row.page + name);
  }
  return [...found];
}

export async function expandDonyayeFolders({
  file = 'data/donyaye-publisher.json',
  catalog = path.join(process.env.VOD_DATA_DIR || 'public/data', 'vod-catalog.json'),
  cacheFile = path.join(process.env.VOD_SYNC_WORK_DIR || '.media-cache/vod-sync', 'donyaye-folders.json'),
  limit = Number(process.env.DONYAYE_FOLDER_LIMIT ?? 400),
  deadline = Math.min(Number(process.env.MAINTENANCE_DEADLINE) || Infinity,
    Date.now() + (Number(process.env.DONYAYE_FOLDER_BUDGET_MS) || (limit > 400 ? 2400000 : 180000))),
  fetchImpl = fetch, sleep = pause,
} = {}) {
  if (!Number.isInteger(limit) || limit < 0 || limit > 3500) throw new Error('Folder limit must be 0–3500');
  const before = await stat(file);
  const index = JSON.parse(await readFile(file, 'utf8'));
  if (!validPublisherIndex(index)) {
    throw new Error('Unexpected publisher index');
  }
  const previous = await readFile(cacheFile, 'utf8').then(JSON.parse).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return {};
  });
  // Supplemental rows never serve as evidence for future scans. On a rebuilt
  // archive the marker is absent, so publisher updates always take precedence.
  for (const key of index.expandedFolders || []) delete index.entries[key];
  index.expandedFolders = [];
  const rows = await findMissing(index, catalog, deadline);
  const report = { seasons: rows.length, requested: 0, rejected: 0, reused: 0, added: 0, expired: false };
  const pages = {};
  const pending = [];
  const now = Date.now();
  for (const row of rows) {
    // Keep an unexpired directory observation through a verified host change.
    // The title, shard, season, disk prefix and quality must all match.
    let cachePage = row.page;
    const host = new URL(row.page).hostname;
    if (!previous.pages?.[cachePage] && DONYAYE_CURRENT_HOST_RE.test(host)
        && index.deliveryCheck?.hosts?.includes(host)) {
      cachePage = cachePage.replace('.hospital-fooriapi.icu/', '.farsi-servicesapi.icu/');
    }
    const cached = previous.pages?.[cachePage];
    if (cached?.id === row.id && cached.checkedAt <= now && now - cached.checkedAt < TTL && Array.isArray(cached.urls)) {
      const urls = cached.urls.filter(url => typeof url === 'string' && url === cachePage + leafOf(url) && row.wanted.has(leafOf(url)))
        .map(url => row.page + leafOf(url));
      if (urls.length) {
        pages[row.page] = { id: row.id, checkedAt: cached.checkedAt, urls };
        report.reused += urls.length;
        continue;
      }
    }
    pending.push(row);
  }
  const cursor = pending.findIndex(row => row.page.localeCompare(previous.lastPage || '') > 0);
  const start = cursor < 0 ? 0 : cursor;
  const queue = pending.slice(start).concat(pending.slice(0, start)).slice(0, limit);
  async function worker() {
    while (report.requested < queue.length && Date.now() + 1500 < deadline) {
      const row = queue[report.requested++];
      try {
        const urls = await listedFolders(row, fetchImpl, deadline - 1000);
        if (urls.length) {
          pages[row.page] = { id: row.id, checkedAt: Date.now(), urls };
          report.added += urls.length;
        }
      } catch { report.rejected++; }
      if (report.requested < queue.length && Date.now() + 300 < deadline) await sleep(300);
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
  report.expired = report.requested < queue.length;
  for (const [page, row] of Object.entries(pages)) {
    const pathName = new URL(page).pathname;
    const parent = decodeURI(pathName.slice(pathName.indexOf('/DonyayeSerial/'))).normalize('NFC');
    for (const url of row.urls) {
      const key = parent + leafOf(url);
      if (Object.hasOwn(index.entries, key)) continue;
      index.entries[key] = [row.id, url];
      index.expandedFolders.push(key);
    }
  }
  const current = await stat(file);
  if (current.mtimeMs !== before.mtimeMs || current.size !== before.size || current.ino !== before.ino) {
    throw new Error('Publisher index changed during folder scan');
  }
  const lastPage = queue[report.requested - 1]?.page || previous.lastPage || '';
  await writeJsonAtomic(cacheFile, { version: 1, lastPage, pages });
  await writeJsonAtomic(file, index);
  return report;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  expandDonyayeFolders({ file: process.argv[2] }).then(report => {
    console.log(JSON.stringify(report));
    if (report.requested && report.rejected === report.requested) {
      throw new Error('All season directory requests failed. Check the publisher response before retrying.');
    }
  }).catch(error => { console.error(error.message); process.exitCode = 1; });
}

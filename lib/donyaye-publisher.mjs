import {
  DONYAYE_ARCHIVE_URL, DONYAYE_PREVIOUS_ARCHIVE_URL, DONYAYE_CURRENT_HOST_RE, DONYAYE_PUBLISHED_URL_RE,
  DONYAYE_EPISODE, donyayeLinkKey, isDonyayePublisherSource, applyDonyayeLinkUpdates, resolveDonyayeDownloadUrl,
} from './donyaye-link-updates.mjs';

// Provider-listed addresses only. A server number or a hostname alone is
// never enough to identify a file. Preserve case and nested disk prefixes.
const current = DONYAYE_PUBLISHED_URL_RE;
const titleId = /^tt\d{5,12}$/;
const unsafePath = /[?#\\]|%2f|%5c|%00|\/(?:\.|%2e){1,2}\//i;
export function validPublisherIndex(index) {
  return index?.version === 1 && (index.sourceUrl === DONYAYE_ARCHIVE_URL || index.sourceUrl === DONYAYE_PREVIOUS_ARCHIVE_URL)
    && index.entries && typeof index.entries === 'object' && !Array.isArray(index.entries);
}

// Generate a candidate for an address in the publisher archive, never for a
// user-provided link. Only the index builder can promote it after probing.
export function deliveryCandidate(value) {
  if (!current.test(value) || unsafePath.test(value)) return null;
  const url = new URL(value);
  url.hostname = url.hostname.replace(/\.farsi-servicesapi\.icu$/, '.hospital-fooriapi.icu');
  return url.href;
}

function pathKey(url) {
  const path = url.pathname.replace(/\/+$/, '');
  const index = path.indexOf('/DonyayeSerial/');
  if (index < 0 || /%2f|%5c|%00/i.test(path) || url.search || url.hash) return null;
  return decodeURI(path.slice(index)).normalize('NFC');
}

export function publisherIndex(source) {
  if (!current.test(source?.sourceUrl) || !isDonyayePublisherSource(source.sourceUrl) ||
      !Array.isArray(source.items)) throw Error('Unexpected publisher listing');
  const entries = Object.create(null);
  let conflicts = 0;
  for (const item of source.items) {
    if (!titleId.test(item.imdbCode)) continue;
    for (const link of item.links || []) {
      if (!current.test(link.url) || unsafePath.test(link.url)) continue;
      let key;
      try { key = pathKey(new URL(link.url)); } catch { continue; }
      if (!key) continue;
      const owner = key.match(/\/(tt\d{5,12})\//i)?.[1];
      if (owner && owner !== item.imdbCode) continue;
      const file = !!donyayeLinkKey(link.url);
      if (!file && !/^\/DonyayeSerial\/series\d*\/.*\/S\d{1,3}\/[^/]+$/i.test(key)) continue;
      if (file && !owner) continue;
      const previous = entries[key];
      if (previous === null) continue;
      const url = link.url.replace(/\/+$/, '');
      if (previous && (previous[0] !== item.imdbCode || previous[1] !== url)) {
        if (previous[0] === item.imdbCode && deliveryCandidate(previous[1]) === deliveryCandidate(url)) {
          if (DONYAYE_CURRENT_HOST_RE.test(new URL(url).hostname)) entries[key] = [item.imdbCode, url];
          continue;
        }
        entries[key] = null;
        conflicts++;
      } else entries[key] = [item.imdbCode, url];
    }
  }
  return { version:1, sourceUrl:DONYAYE_ARCHIVE_URL, observedUrl:source.sourceUrl, observedAt:source.scrapedAt, conflicts, entries };
}

export function publishedDonyayeUrl(value, index, id) {
  if (!validPublisherIndex(index) || !value?.includes('/DonyayeSerial/')
      || unsafePath.test(value) || !donyayeLinkKey(value)) return value;
  const raw = new URL(value);
  if (!/^\/(?:dl\d+\/)?DonyayeSerial\//.test(raw.pathname)) return value;
  const key = pathKey(raw);
  if (!key || index.entries[key] === null) return value;
  let row = index.entries[key];
  let suffix = '';
  if (!row) {
    const parent = key.slice(0, key.lastIndexOf('/'));
    row = index.entries[parent];
    if (!row || !/^\/DonyayeSerial\/series\d*\//i.test(parent)) return value;
    const season = parent.match(/\/S(\d+)\//i)?.[1];
    suffix = raw.pathname.slice(raw.pathname.lastIndexOf('/'));
    const ep = suffix.match(DONYAYE_EPISODE);
    if (!season || !ep || Number(ep[1]) !== Number(season)) return value;
  }
  if (!Array.isArray(row) || !titleId.test(row[0]) || (id && id !== row[0])
      || !current.test(row[1]) || unsafePath.test(row[1])) return value;
  const candidate = row[1] + suffix;
  if (DONYAYE_CURRENT_HOST_RE.test(raw.hostname) && !DONYAYE_CURRENT_HOST_RE.test(new URL(candidate).hostname)) return value;
  return donyayeLinkKey(candidate) === key ? candidate : value;
}

export function applyPublisherIndex(item, index, updates, now = Date.now()) {
  if (!index || !item?.links) return item;
  const id = item.imdbCode || item.id;
  const checks = updates?.items?.[id]?.checks || [];
  const convert = link => {
    const url = publishedDonyayeUrl(link.url, index, id);
    if (url === link.url) return link;
    if (checks.some(check => check.url === url && check.state === 'missing'
      && now >= Date.parse(check.checkedAt) && now - Date.parse(check.checkedAt) < 7 * 86400000)) return link;
    // A listing establishes provenance, not a media verification timestamp.
    return { ...link, url, sourceUrl: index.observedUrl || index.sourceUrl, verifiedAt: undefined,
      sourceOriginalUrl: link.sourceOriginalUrl || link.url };
  };
  return { ...item, links:item.links.map(convert),
    ...(item.f2myExtraLinks ? { f2myExtraLinks:item.f2myExtraLinks.map(convert) } : {}) };
}

// A 404 applies to a particular address, not every future host of that file.
// Check the listing before quarantine, then cover verified repair additions.
export function applyDonyayeSources(item, index, updates, now = Date.now()) {
  const mapped = applyPublisherIndex(item, index, updates, now);
  const repaired = applyDonyayeLinkUpdates(mapped, updates, now);
  return repaired === mapped ? mapped : applyPublisherIndex(repaired, index, updates, now);
}

export function resolvePublishedDownload(url, index, updates, now = Date.now()) {
  const candidate = publishedDonyayeUrl(url, index);
  if (candidate !== url) {
    const mapped = resolveDonyayeDownloadUrl(candidate, updates, now);
    if (mapped) return mapped;
  }
  const repaired = resolveDonyayeDownloadUrl(url, updates, now);
  if (!repaired || repaired === url) return repaired;
  const fresh = publishedDonyayeUrl(repaired, index);
  return fresh === repaired ? repaired : resolveDonyayeDownloadUrl(fresh, updates, now) || repaired;
}

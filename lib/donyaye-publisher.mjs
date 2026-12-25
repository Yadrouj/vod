import { DONYAYE_ARCHIVE_URL, DONYAYE_EPISODE, donyayeLinkKey, isDonyayePublisherSource } from './donyaye-link-updates.mjs';

// Provider-listed addresses only. A server number or a hostname alone is
// never enough to identify a file. Preserve case and nested disk prefixes.
const current = /^https:\/\/dls[2345679]?\.farsi-servicesapi\.icu\/(?:dl\d+\/)?DonyayeSerial\//;
const titleId = /^tt\d{5,12}$/;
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
      if (!current.test(link.url)) continue;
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
        entries[key] = null;
        conflicts++;
      } else entries[key] = [item.imdbCode, url];
    }
  }
  return { version:1, sourceUrl:DONYAYE_ARCHIVE_URL, observedUrl:source.sourceUrl, observedAt:source.scrapedAt, conflicts, entries };
}

export function publishedDonyayeUrl(value, index, id) {
  if (!index?.entries || index.version !== 1 || index.sourceUrl !== DONYAYE_ARCHIVE_URL ||
      !value?.includes('/DonyayeSerial/') || !donyayeLinkKey(value)) return value;
  const raw = new URL(value);
  const key = pathKey(raw);
  if (!key) return value;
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
  if (!Array.isArray(row) || !titleId.test(row[0]) || (id && id !== row[0]) || !current.test(row[1])) return value;
  const candidate = row[1] + suffix;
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
      && now - Date.parse(check.checkedAt) < 7 * 86400000)) return link;
    // A listing establishes provenance, not a media verification timestamp.
    return { ...link, url, sourceUrl: DONYAYE_ARCHIVE_URL, verifiedAt: undefined,
      sourceOriginalUrl: link.sourceOriginalUrl || link.url };
  };
  return { ...item, links:item.links.map(convert),
    ...(item.f2myExtraLinks ? { f2myExtraLinks:item.f2myExtraLinks.map(convert) } : {}) };
}

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { donyayeLinkKey, applyDonyayeLinkUpdates, mergeDonyayeUpdateSets, isLegacyDonyayeEpisode, isDonyayePublisherSource } from '../lib/donyaye-link-updates.mjs';
import { contentRestriction } from '../lib/content-restrictions.mjs';
import { applyPublisherIndex, validPublisherIndex } from '../lib/donyaye-publisher.mjs';
import { probeDonyayeMedia } from './donyaye-link-health.mjs';
import { streamVodArchiveItems } from './vod-json-stream.mjs';

// The old /series/ tree has no IMDb folders. Match a published path only when
// exactly one title owns it in both the fresh source and the full catalog.
async function uniqueLegacyOwners(source, titleDir, deadline) {
  const publishers = new Map();
  for (const item of source.items) {
    const id = item.imdbCode || item.id;
    for (const link of item.links || []) {
      const key = donyayeLinkKey(link.url);
      if (!isLegacyDonyayeEpisode(key)) continue;
      publishers.set(key, publishers.has(key) && publishers.get(key) !== id ? null : id);
    }
  }
  const owners = new Map();
  let count = 0;
  try {
    const metadata = await streamVodArchiveItems(path.join(titleDir, '..', 'vod-catalog.json'), item => {
      if (Date.now() >= deadline) throw new Error('Catalog ownership check timed out');
      count++;
      for (const link of [...(item.links || []), ...(item.f2myExtraLinks || [])]) {
        const key = donyayeLinkKey(link.url);
        if (!publishers.get(key)) continue;
        if (publishers.get(key) !== (item.imdbCode || item.id)) {
          publishers.delete(key);
          owners.delete(key);
        } else owners.set(key, publishers.get(key));
      }
    });
    if (metadata.totalTitles != null && Number(metadata.totalTitles) !== count) throw new Error('Incomplete catalog');
    return owners;
  } catch (error) {
    console.warn('Legacy replacements skipped:', error.message);
    return new Map();
  }
}

export async function refreshDonyayeLinks(source, { titleDir, initial, publisher, probe = probeDonyayeMedia, limit = 800, deadline = Infinity, observedFailures = [], onProgress = () => {} } = {}) {
  let updates = mergeDonyayeUpdateSets(initial || { version: 1, items: {} }, { version: 1, items: {} });
  const age = Date.now() - Date.parse(source.scrapedAt);
  const freshPublisher = !source.feedWarning && isDonyayePublisherSource(source.sourceUrl) && age >= 0 && age < 7 * 86400000;
  let legacyOwners;
  const report = { sourceTitles: source.items.length, comparedTitles: 0, probes: 0, added: 0, replaced: 0, keptHealthy: 0,
    legacyReplaced: 0, networkReplaced: 0,
    unavailableCandidates: 0, restrictedSkipped: 0, quarantined: 0, restored: 0, recheckedHealthy: 0, budgetExhausted: false, checks: [], titleReadFailures: [] };
  const cache = new Map();
  const check = async (url, confirmation = false) => {
    if (!confirmation && cache.has(url)) return cache.get(url);
    if (report.probes >= limit || Date.now() >= deadline) { report.budgetExhausted = true; return { state: 'budget-exhausted' }; }
    report.probes++;
    const result = await probe(url, { requireRange: true, timeoutMs: Math.min(8000, deadline - Date.now()) });
    cache.set(url, result);
    report.checks.push({ url, ...(confirmation ? { confirmation: true } : {}), ...result });
    if (report.probes % 50 === 0) onProgress({ probes: report.probes, added: report.added, replaced: report.replaced, quarantined: report.quarantined });
    return result;
  };
  const confirmed = new Set();
  const confirmFailure = async (url, canReplace) => {
    const first = await check(url);
    if (confirmed.has(url) || !(first.state === 'missing' || (canReplace && first.state === 'network-unverified'))) return first;
    const second = await check(url, true);
    // A conflicting response or exhausted budget cannot establish a failure.
    const result = second.state === first.state || second.state === 'verified' ? second : { state: 'unverified' };
    cache.set(url, result);
    confirmed.add(url);
    return result;
  };
  const incomingItems = new Map(source.items.map(item => [item.imdbCode || item.id, item]));
  const observed = new Map();
  const priority = new Set();
  for (const [id, patch] of Object.entries(updates.items || {})) {
    const urls = [...(patch.checks || []).map(row => row.url), ...(patch.links || []).map(link => link.url),
      ...(patch.replacements || []).flatMap(row => [row.fromUrl, row.link.url])];
    if (urls.length) observed.set(id, [...new Set(urls)]);
  }
  for (const row of observedFailures) {
    const id = row.itemId;
    if (!/^tt\d{5,12}$/.test(id) || !donyayeLinkKey(row.url)) continue;
    priority.add(id);
    observed.set(id, [...new Set([row.url, ...(observed.get(id) || [])])]);
  }
  for (const id of observed.keys()) if (!incomingItems.has(id)) incomingItems.set(id, { imdbCode: id, links: [] });
  for (const id of new Set([...priority, ...incomingItems.keys()])) {
    if (report.probes >= limit || Date.now() >= deadline) { report.budgetExhausted = true; break; }
    // Archive HTML may still list the previous hosts. Probe the location
    // actually served to viewers for this exact file or expanded episode.
    const incoming = applyPublisherIndex(incomingItems.get(id), publisher);
    if (!/^tt\d{5,12}$/.test(id)) continue;
    if (contentRestriction(incoming)) { report.restrictedSkipped++; continue; }
    let raw;
    try { raw = JSON.parse(await readFile(path.join(titleDir, `${id}.json`), 'utf8')); }
    catch (error) {
      if (error.code === 'ENOENT') continue;
      if (['UNKNOWN', 'EIO'].includes(error.code)) {
        report.titleReadFailures.push({ id, code: error.code });
        console.warn(`Preserving unreadable title ${id}: ${error.code}`);
        continue;
      }
      throw error;
    }
    if ((raw.imdbCode || raw.id) !== id || contentRestriction(raw)) { report.restrictedSkipped++; continue; }
    const rawLinks = [...(raw.links || []), ...(raw.f2myExtraLinks || [])];
    // Compare the current targets before quarantine filtering so the publisher
    // can revive a missing replacement, including a move back to its first URL.
    const item = applyDonyayeLinkUpdates(raw, updates, 0);
    const links = [...rawLinks, ...item.links, ...(item.f2myExtraLinks || [])];
    const rawKeys = new Set(rawLinks.map(link => donyayeLinkKey(link.url)));
    const urls = new Set(links.map(link => link.url));
    const byKey = new Map(links.map(link => [donyayeLinkKey(link.url), link]).filter(([key]) => key));
    report.comparedTitles++;
    const patch = { links: [], replacements: [], checks: [] };
    const candidates = new Map();
    const observedUrls = new Set(observed.get(id) || []);
    const compare = new Set(observedUrls);
    for (const link of incoming.links || []) {
      const key = donyayeLinkKey(link.url);
      const legacy = isLegacyDonyayeEpisode(key);
      if (!key || (legacy ? !freshPublisher : !key.split('?')[0].includes(`/${id}/`))) continue;
      if (contentRestriction({ itemId: id, url: link.url })) continue;
      const existing = byKey.get(key);
      if (existing?.url === link.url || (!existing && legacy)) continue;
      if (legacy && (!rawKeys.has(key) || new URL(link.url).protocol !== 'https:')) continue;
      if (!candidates.has(key)) candidates.set(key, []);
      candidates.get(key).push(link);
      if (existing) compare.add(existing.url);
    }
    const verifyCandidate = async key => {
      for (const link of candidates.get(key) || []) {
        const verified = await check(link.url);
        if (verified.state !== 'verified') { report.unavailableCandidates++; continue; }
        return { ...link, sourceProvider: 'donyayeserial', sourceUrl: source.sourceUrl,
          verifiedAt: verified.checkedAt || new Date().toISOString() };
      }
    };
    for (const url of compare) {
      if (report.budgetExhausted) break;
      const key = donyayeLinkKey(url);
      if (!key || (!urls.has(url) && !key.split('?')[0].includes(`/${id}/`))) continue;
      const canReplace = candidates.has(key) && byKey.get(key)?.url === url;
      const checked = await confirmFailure(url, canReplace && freshPublisher);
      if (observedUrls.has(url) && ['missing', 'verified'].includes(checked.state)) {
        patch.checks.push({ url, state: checked.state, checkedAt: checked.checkedAt || new Date().toISOString() });
        if (checked.state === 'verified') {
          if (updates.items?.[id]?.checks?.some(row => row.url === url && row.state === 'missing')) report.restored++;
          else report.recheckedHealthy++;
        }
      }
      if (checked.state === 'verified') { if (canReplace) report.keptHealthy++; continue; }
      const networkFailure = checked.state === 'network-unverified' && freshPublisher;
      if (canReplace && (checked.state === 'missing' || networkFailure)) {
        const legacy = isLegacyDonyayeEpisode(key);
        if (legacy) legacyOwners ??= await uniqueLegacyOwners(source, titleDir, deadline);
        const next = !legacy || legacyOwners.get(key) === id ? await verifyCandidate(key) : null;
        if (next) {
          // Keep previous download URLs working across a second publisher move.
          const previous = updates.items?.[id];
          const originals = (previous?.replacements || []).filter(row => row.link.url === url).map(row => row.fromUrl);
          // Include a self-map if the publisher returns to its original host.
          // It overrides any older bundled redirect away from that host.
          for (const fromUrl of new Set([url, ...originals])) {
            patch.replacements.push({ fromUrl, link: next, ...(legacy ? { legacyOwner: id } : {}) });
          }
          if (previous?.links?.some(link => link.url === url)) patch.links.push(next);
          report.replaced++;
          if (legacy) report.legacyReplaced++;
          if (networkFailure) report.networkReplaced++;
          continue;
        }
      }
      if (checked.state === 'missing' && observedUrls.has(url)) report.quarantined++;
    }
    for (const key of candidates.keys()) {
      if (report.budgetExhausted) break;
      if (byKey.has(key)) continue;
      const next = await verifyCandidate(key);
      if (next) { patch.links.push(next); report.added++; }
    }
    if (patch.links.length || patch.replacements.length || patch.checks.length) updates = mergeDonyayeUpdateSets(updates,
      { version: 1, checkedAt: new Date().toISOString(), items: { [id]: patch } });
  }
  return { updates, report };
}

async function main() {
  const sourceFile = process.argv[2];
  if (!sourceFile) throw new Error('Usage: node scripts/refresh-donyaye-links.mjs SOURCE_JSON [OUTPUT_JSON] [REPORT_JSON]');
  const dataDir = path.resolve(process.env.VOD_DATA_DIR || 'public/data');
  const output = process.argv[3] || path.join(dataDir, 'donyaye-link-updates.json');
  const read = async file => JSON.parse(await readFile(file, 'utf8'));
  const bundled = await read(path.join(path.dirname(fileURLToPath(import.meta.url)), '../lib/data/donyaye-link-updates.json'));
  const previous = await read(output).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  const source = await read(sourceFile);
  if (!Array.isArray(source.items) || !source.items.length) throw new Error('Empty/invalid source snapshot; repairs preserved');
  const index = await read('data/donyaye-publisher.json').catch(error => {
    if (error.code !== 'ENOENT') console.warn('Publisher lookup unavailable:',error.message);
    return null;
  });
  const failures = process.env.DONYAYE_REPAIR_FAILURES_FILE ? await read(process.env.DONYAYE_REPAIR_FAILURES_FILE) : [];
  // Hundreds of sequential eight-second timeouts must not consume the
  // entire video job before the series and publication steps can start.
  const maintenanceDeadline = Number(process.env.MAINTENANCE_DEADLINE) || Infinity;
  const budget = Number(process.env.DONYAYE_REPAIR_BUDGET_MS) || (Number.isFinite(maintenanceDeadline) ? 120_000 : Infinity);
  const result = await refreshDonyayeLinks(source, { titleDir: path.join(dataDir, 'titles'),
    publisher: validPublisherIndex(index) ? index : null,
    deadline: Math.min(maintenanceDeadline, Date.now() + budget),
    initial: mergeDonyayeUpdateSets(bundled, previous), observedFailures: failures,
    onProgress: progress => console.log(JSON.stringify({ phase: 'donyaye-media-verification', ...progress })),
    limit: Math.max(1, Math.min(5000, Number(process.env.DONYAYE_REPAIR_PROBE_LIMIT) || 800)) });
  result.updates.sourceUrl = source.sourceUrl;
  result.updates.sourceSnapshotAt = source.scrapedAt || null;
  await mkdir(path.dirname(output), { recursive: true });
  const temp = `${output}.${process.pid}.tmp`;
  await writeFile(temp, JSON.stringify(result.updates, null, 2)); await rename(temp, output);
  if (process.argv[4]) await writeFile(process.argv[4], JSON.stringify(result.report, null, 2));
  console.log(JSON.stringify({ ...result.report, checks: undefined, output }, null, 2));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(error => { console.error(error); process.exitCode = 1; });

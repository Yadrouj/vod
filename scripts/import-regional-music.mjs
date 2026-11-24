/** Bounded, repeatable import of the six public collection pages requested by
 * the owner. No pagination crawling, guessed files, lyrics or copied reviews.
 * Run: node --use-env-proxy scripts/import-regional-music.mjs */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { register } from 'tsx/cjs/api';

export const collectionSeeds = [
  ['lori', 'لری؛ گلچین محلی', 'لری', 'آهنگ-لری-جدید'],
  ['mazandarani', 'مازندرانی؛ آوای شمال', 'مازندرانی', 'آهنگ-محلی-مازندرانی'],
  ['kurmanji', 'کرمانجی؛ ریتم و آواز', 'کرمانجی', 'آهنگ-کرمانجی'],
  ['ai', 'بازآفرینی‌های هوش مصنوعی', 'هوش مصنوعی', 'هوش-مصنوعی'],
  ['bakhtiari', 'بختیاری؛ صدای زاگرس', 'بختیاری', 'آهنگ-های-بختیاری-جدید'],
].map(([key, title, tag, slug]) => ({ key, title, tag, url: `https://www.jenab-music.com/${encodeURIComponent(slug)}/` }));
export const loriMusicdelUrl = `https://musicdel.ir/${encodeURIComponent('لری')}/`;
const cacheDir = '.media-cache/regional-music';
const file = 'lib/data/regional-music-collections.json';
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 18);
export const decodeHtml = value => String(value ?? '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#(?:0*39|x27);/g, "'")
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&nbsp;/g, ' ').trim();
const clean = value => decodeHtml(value).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const normal = value => clean(value).normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
  .replace(/[\u064b-\u065f\u0670]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
function attrs(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w-]+)\s*=\s*(["'])([\s\S]*?)\2/g)].map(m => [m[1].toLowerCase(), decodeHtml(m[3])]));
}
function publicFile(value) {
  try {
    const url = new URL(decodeHtml(value));
    if (url.protocol !== 'https:' || url.username || url.password || !['sv.jenab-music.com', 'dl.musicdel.ir'].includes(url.hostname)
      || !/\.mp3$/i.test(url.pathname)) return null;
    return url.href;
  } catch { return null; }
}

export function parseJenabCollection(html, seed) {
  const image = [...html.matchAll(/<img\b[^>]*>/gi)].map(m => attrs(m[0]))
    .flatMap(a => [a['data-src'], a.src]).find(url => /^https:\/\/www\.jenab-music\.com\/wp-content\/uploads\//.test(url ?? '')) ?? null;
  const tracks = [], skipped = [];
  const blocks = [...html.matchAll(/<div\b[^>]*class=["'][^"']*\bthisTrack\b[^"']*["'][^>]*>([\s\S]*?)(?=<div\b[^>]*class=["'][^"']*\bthisTrack\b|<audio\b|$)/gi)];
  for (const block of blocks.slice(0, 120)) {
    const label = clean(block[1].match(/<b\b[^>]*>([\s\S]*?)<\/b>/i)?.[1]);
    const parts = label.split(/\s+[-–—]\s+/u);
    if (parts.length < 2 || !parts[0] || !parts.slice(1).join('')) { skipped.push({ label, reason: 'performer-not-explicit' }); continue; }
    const links = new Map();
    for (const match of block[1].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const a = attrs(match[1]), url = publicFile(a.href);
      if (!url || !/\bplayLink\b/.test(a.class ?? '')) continue;
      const labels = links.get(url) ?? new Set(); labels.add(clean(match[2])); links.set(url, labels);
    }
    if (!links.size) continue;
    tracks.push({ title: parts.slice(1).join(' - '), artist: parts[0], label, coverUrl: image, sourceUrl: seed.url,
      provider: 'jenab-music', publisher: 'جناب موزیک', tag: seed.tag, ai: seed.key === 'ai',
      sources: [...links].map(([url, labels]) => ({ url, quality: labels.size === 1 && /^(128|320)$/.test([...labels][0]) ? `${[...labels][0]} kbps` : null })) });
  }
  return { tracks, skipped, coverUrl: image };
}

export function parseMusicdelLori(html) {
  const tracks = [], seen = new Set();
  for (const match of html.matchAll(/<button\b[^>]*\bdata-src=["'][^>]+>/gi)) {
    const a = attrs(match[0]), primary = publicFile(a['data-src']);
    if (!primary || !a['data-t'] || !a['data-a'] || !/^https:\/\/musicdel\.ir\/single-tracks\/\d+\/$/.test(a['data-url'] ?? '')) continue;
    if (/^(?:با صدای مرد|با صدای زن|ناشناس|نامشخص)$/.test(clean(a['data-a'])) && !/هوش مصنوعی/.test(a['data-t'])) continue;
    if (seen.has(a['data-url'])) continue; seen.add(a['data-url']);
    const stem = url => new URL(url).pathname.replace(/(?:[- ]128)?\.mp3$/i, '');
    const block = html.slice(match.index + match[0].length, match.index + match[0].length + 2400).split(/<button\b/i)[0];
    const urls = [...new Set([primary, ...[...block.matchAll(/https:\/\/dl\.musicdel\.ir\/[^"'<>\s]+\.mp3/gi)].map(m => publicFile(m[0])).filter(Boolean)])]
      .filter(url => stem(url) === stem(primary));
    tracks.push({ title: clean(a['data-t']), artist: clean(a['data-a']), label: `${clean(a['data-a'])} - ${clean(a['data-t'])}`,
      coverUrl: a['data-img'] || null, sourceUrl: a['data-url'], provider: 'musicdel', publisher: 'موزیکدل', tag: 'لری',
      ai: /هوش مصنوعی/.test(a['data-t']), sources: urls.map(url => ({ url, quality: /[- ]128\.mp3$/i.test(new URL(url).pathname) ? '128 kbps' : '320 kbps' })) });
    if (tracks.length >= 75) break;
  }
  return tracks;
}

async function main() {
  register();
  const require = createRequire(import.meta.url);
  const { loadMusicIndex, normalizeMusicTrack } = require('../lib/music.ts');
  const { musicRecordingKeys } = require('../lib/music-landing-selection.ts');
  await mkdir(cacheDir, { recursive: true });
  const previous = JSON.parse(await readFile(file, 'utf8'));
  const archive = await loadMusicIndex();
  if (archive.tracks.length < 1000) throw Error('Full archive required for matching; previous bundle preserved.');
  const observedAt = new Date().toISOString();
  const identities = new Map(), artistNames = new Map();
  for (const artist of archive.artists) for (const name of [artist.name, artist.slug, ...(artist.aliases ?? [])]) {
    const key = normal(name), current = artistNames.get(key);
    artistNames.set(key, current === undefined || current?.slug === artist.slug ? artist : null);
  }
  for (const original of archive.tracks) {
    const track = normalizeMusicTrack(original);
    for (const key of musicRecordingKeys(track)) {
      const existing = identities.get(key);
      identities.set(key, existing === undefined || existing?.id === track.id ? track : null);
    }
  }
  const checks = JSON.parse(await readFile(`${cacheDir}/checks.json`, 'utf8').catch(() => '{}'));
  const checkPending = new Map();
  async function reachable(url) {
    if (checkPending.has(url)) return checkPending.get(url);
    const task = (async () => {
      const cached = checks[url];
      if (cached?.ok && Date.now() - Date.parse(cached.checkedAt) < 86400_000) return cached;
      const result = { ok: false, checkedAt: new Date().toISOString(), status: 0, reason: '' };
      try {
        const response = await fetch(url, { headers: { Range: 'bytes=0-2047' }, signal: AbortSignal.timeout(18000) });
        result.status = response.status;
        const reader = response.body?.getReader();
        const chunk = await reader?.read();
        const bytes = chunk?.value ?? new Uint8Array();
        const starts = new TextDecoder().decode(bytes.subarray(0, 100)).trimStart();
        result.ok = [200, 206].includes(response.status) && publicFile(response.url) !== null && bytes.length > 32
          && !/text\/html|application\/json/i.test(response.headers.get('content-type') ?? '') && !/^[<{]/.test(starts)
          && (starts.startsWith('ID3') || [...bytes.subarray(0, 2048)].some((b, i) => b === 255 && (bytes[i + 1] & 224) === 224));
        // The reader owns the stream; cancel it even on servers ignoring Range.
        await reader?.cancel().catch(() => {});
      } catch (error) { result.reason = error.code ?? error.name; }
      checks[url] = result;
      return result;
    })();
    checkPending.set(url, task);
    return task;
  }
  async function page(url, key) {
    const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
    if (!response.ok) throw Error(`Collection ${key}: HTTP ${response.status}; previous bundle preserved.`);
    const html = await response.text();
    await writeFile(`${cacheDir}/${key}.html`, html);
    return html;
  }
  const groups = [];
  for (const seed of collectionSeeds) {
    const parsed = parseJenabCollection(await page(seed.url, seed.key), seed);
    if (!parsed.tracks.length) throw Error(`No public tracks parsed for ${seed.key}; previous bundle preserved.`);
    groups.push({ ...seed, ...parsed });
  }
  const extra = parseMusicdelLori(await page(loriMusicdelUrl, 'musicdel-lori'));
  if (!extra.length) throw Error('Musicdel Lori structure changed; previous bundle preserved.');
  groups.find(group => group.key === 'lori').tracks.push(...extra);
  const tracks = new Map(), artists = new Map(), playlists = [], audit = [];
  const newIds = new Set(previous.newTrackIds ?? []);
  let matchedCount = 0;
  for (const group of groups) {
    const members = [];
    // Three concurrent files at most; the next batch waits before starting.
    for (let offset = 0; offset < group.tracks.length; offset += 3) {
      const batch = await Promise.all(group.tracks.slice(offset, offset + 3).map(async item => {
        const sources = [];
        for (const source of item.sources) {
          const check = await reachable(source.url);
          if (check.ok) sources.push({ ...source, label: `${item.publisher} · لینک ناشر`, kind: 'stream', provider: item.provider,
            sourcePageUrl: item.sourceUrl, available: true, checkedAt: check.checkedAt });
        }
        if (!sources.length) { audit.push({ label: item.label, state: 'no-verified-audio', sourceUrl: item.sourceUrl }); return null; }
        // Synthetic performances never masquerade as a living/deceased singer's
        // new original recording. The publisher's attribution stays in the title.
        const artistName = item.ai ? 'بازآفرینی هوش مصنوعی' : item.artist;
        const ref = artistNames.get(normal(artistName)) ?? {
          slug: item.ai ? 'ai-recreations' : artistName.replace(/\s+/g, '-'), name: artistName, sourceUrl: item.sourceUrl,
        };
        const title = item.ai ? `${item.label}${/هوش مصنوعی/.test(item.label) ? '' : ' (هوش مصنوعی)'}` : item.title;
        const candidate = { id: `regional-${hash(sources[0].url)}`, kind: 'track', title, persianTitle: title,
          artist: { slug: ref.slug, name: ref.name, sourceUrl: ref.sourceUrl }, artists: [{ slug: ref.slug, name: ref.name, sourceUrl: ref.sourceUrl }],
          coverUrl: item.coverUrl, description: item.ai ? 'بازآفرینی با هوش مصنوعی طبق برچسب ناشر؛ اجرای اصیل یا اثر تازهٔ خوانندگان نام‌برده نیست.' : null,
          sourceUrl: item.sourceUrl, publishedAt: null, addedAt: observedAt, category: `موسیقی ${item.tag}`, moods: [item.tag],
          folder: { root: 'Music', year: null, month: null, day: null }, sources };
        const matches = new Map(musicRecordingKeys(candidate).flatMap(key => identities.get(key) ? [[identities.get(key).id, identities.get(key)]] : []));
        // Ambiguous metadata is not permission to overwrite an existing song.
        const existing = matches.size === 1 ? [...matches.values()][0] : null;
        const ourSynthetic = item.ai && existing?.id.startsWith('regional-');
        const track = existing ? { ...candidate, id: existing.id, title: ourSynthetic ? title : existing.title, persianTitle: ourSynthetic ? title : existing.persianTitle,
          artist: existing.artist, artists: existing.artists, coverUrl: existing.coverUrl || item.coverUrl,
          addedAt: existing.addedAt, publishedAt: existing.publishedAt,
          ...(existing.idAliases?.length ? { idAliases: existing.idAliases } : {}) } : candidate;
        if (existing) matchedCount++; else newIds.add(track.id);
        const profile = artists.get(track.artist.slug) ?? ref;
        artists.set(track.artist.slug, { ...profile, coverUrl: profile.coverUrl || track.coverUrl, trackIds: [...new Set([...(profile.trackIds ?? []), track.id])], categories: [...new Set([...(profile.categories ?? []), track.category])] });
        return track;
      }));
      for (const track of batch.filter(Boolean)) {
        const existing = tracks.get(track.id);
        if (existing) tracks.set(track.id, { ...existing, moods: [...new Set([...(existing.moods ?? []), track.category, ...(track.moods ?? [])])],
          sources: [...new Map([...existing.sources, ...track.sources].map(source => [source.url, source])).values()] });
        else tracks.set(track.id, track);
        for (const key of musicRecordingKeys(track)) identities.set(key, track);
        members.push(track.id);
      }
      if (offset % 15 === 0) console.log(JSON.stringify({ collection: group.key, checked: Math.min(offset + 3, group.tracks.length), total: group.tracks.length, verified: members.length }));
      await new Promise(resolve => setTimeout(resolve, 180));
    }
    const trackIds = [...new Set(members)];
    if (!trackIds.length) throw Error(`No verified files for ${group.key}; previous bundle preserved.`);
    playlists.push({ id: `regional-${group.key}`, title: group.title, scope: 'iranian', mood: group.tag, selection: 'regional-publisher',
      description: group.key === 'ai' ? 'گلچین بازآفرینی‌های هوش مصنوعی با برچسب ناشر؛ این اجراها آثار اصیل تازهٔ خوانندگان نام‌برده نیستند.'
        : `گلچین ${group.tag} از صفحه‌های عمومی ناشر؛ تازه در آرشیو سرونما، نه لزوماً تازه‌منتشرشده.`,
      trackIds, covers: [...new Set(trackIds.map(id => tracks.get(id).coverUrl).filter(Boolean))].slice(0, 4),
      artistCount: new Set(trackIds.flatMap(id => tracks.get(id).artists.map(a => a.slug))).size, updatedAt: observedAt,
      publisher: { name: group.key === 'lori' ? 'جناب موزیک و موزیکدل' : 'جناب موزیک', url: group.url },
      publishers: [{ name: 'جناب موزیک', url: group.url }, ...(group.key === 'lori' ? [{ name: 'موزیکدل', url: loriMusicdelUrl }] : [])] });
    audit.push(...group.skipped.map(item => ({ ...item, state: 'not-imported', collection: group.key })));
  }
  const bundle = { observedAt, tracks: [...tracks.values()], newTrackIds: [...newIds].filter(id => tracks.has(id)), artists: [...artists.values()], playlists };
  await writeFile(`${cacheDir}/checks.json`, JSON.stringify(checks));
  await writeFile(`${cacheDir}/import-report.json`, JSON.stringify({ observedAt, verifiedTracks: tracks.size, matchedCount, playlists: playlists.map(p => ({ id: p.id, count: p.trackIds.length })), audit }, null, 2));
  await writeFile(`${file}.tmp`, JSON.stringify(bundle)); await rename(`${file}.tmp`, file);
  console.log(JSON.stringify({ verifiedTracks: tracks.size, matchedCount, playlists: playlists.map(p => ({ id: p.id, count: p.trackIds.length })), skipped: audit.length }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(error => { console.error(error); process.exitCode = 1; });

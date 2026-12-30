import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mergeAlternativeSourceUpdates, validAlternativeLink } from "../lib/alternative-source-links.mjs";
import { writeJsonAtomic } from "./atomic-json.mjs";
import { plainText } from "./moviesho-source-lib.mjs";

export const SOURCE = "https://wizardingcenter.com/articles/news/hp-tv-series/harry-potter-tv-show-s1-download/";
const ID = "tt13918446";
const tokenLink = /^https:\/\/wizardingcenter\.com\/\?wc_dl_media=[\w-]{1,1024}$/i;
const digits = text => text.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15));
const classes = attrs => attrs.match(/(?:^|\s)class\s*=\s*["']([^"']+)["']/i)?.[1].split(/\s+/) || [];

export function parseWizardingEpisodes(html) {
  const links = new Map();
  for (const [, attrs, body] of html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<details\b([^>]*)>([\s\S]*?)<\/details>/gi)) {
    const card = classes(attrs);
    if (!card.includes("wc-hp-ep-card") || card.includes("wc-hp-soon")) continue;
    // The current layout puts the number in its own span and the story title in the old one.
    const heading = body.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i)?.[1] ?? body;
    const spans = [...heading.matchAll(/<span\b([^>]*)>([\s\S]*?)<\/span>/gi)];
    const field = name => spans.find(([, attrs]) => classes(attrs).includes(name))?.[2];
    const number = field("wc-hp-num") ?? field("wc-hp-ep-title");
    const episode = Number(digits(plainText(number)).match(/^قسمت\s+0?([1-8])$/u)?.[1]);
    const cardNumber = attrs.match(/\bid\s*=\s*["']episode-(\d+)["']/i)?.[1];
    if (!episode || (cardNumber && Number(cardNumber) !== episode)) continue;
    for (const [, button, label] of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const flags = classes(button);
      if (!flags.includes("wc-hp-btn-primary") || flags.includes("wc-hp-btn-disabled") || /aria-disabled=["']true/i.test(button)) continue;
      const url = button.match(/\shref\s*=\s*["']([^"']{1,1200})["']/i)?.[1];
      const text = digits(plainText(label));
      const format = text.match(/\b(720p|1080p|2160p|4k)(?:hd)?\b/i)?.[1].toLowerCase();
      const quality = format === "4k" ? "2160p" : format;
      if (!url || !quality || (!tokenLink.test(url) && !directFile(url, { episode, quality }))) continue;
      // New cards mix raw and Persian-subtitled encodes. Older cards have no button details.
      const detail = label.match(/<small\b[^>]*\bwc-hp-detail\b[^>]*>([\s\S]*?)<\/small>/i)?.[1];
      const subtitled = detail ? /سافت[\s‌-]*ساب|soft[\s-]*sub/i.test(plainText(detail)) : !card.includes("wc-hp-raw");
      const group = subtitled ? "SoftSub" : "Original";
      const size = text.match(/\b[\d.]+\s*(?:MB|GB)\b/i)?.[0] || null;
      // Multiple codecs and subtitle editions may share the same resolution.
      links.set(url, { episode, quality, group, size, url });
    }
  }
  return [...links.values()];
}

async function readArticle(fetchImpl, signal) {
  const page = await fetchImpl(SOURCE, { redirect: "error", signal });
  if (!page.ok || !page.body || !/^text\/html\b/i.test(page.headers.get("content-type") || "")) {
    await page.body?.cancel();
    throw new Error("Wizarding Center article unavailable (HTTP " + page.status + ")");
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of page.body) {
    bytes += chunk.byteLength;
    if (bytes > 2 * 1024 ** 2) throw new Error("Oversized Wizarding Center article");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function directFile(url, candidate) {
  if (typeof url !== "string") return null;
  const mirror = url.match(/^https:\/\/dl5\.sermoviedown\.pw\/Series\/2026\/Harry\.Potter\/S1\/(1080HD|720x265)\/(Harry\.Potter(?:\.and\.the\.Philosophers\.Stone)?\.S01E0([1-8])\.(1080p|720p)\.[\w.-]{1,160}\.Sermovie\.mkv)$/);
  if (mirror) {
    const [, directory, filename, episode, quality] = mirror;
    if (Number(episode) !== candidate.episode || quality !== candidate.quality || !directory.startsWith(quality.slice(0, -1))) return null;
    if (/\b(?:teaser|preview|trailer|sample|clip)\b/i.test(filename)) return null;
    return filename;
  }
  const file = url.match(/^https:\/\/downloads\.wizardingcenter\.com\/(Harry\.Potter\.and\.the\.Philosophers\.Stone\.S01E0([1-8])\.[\w.-]{1,200}\.(?:mp4|mkv))$/i);
  if (!file || Number(file[2]) !== candidate.episode || file[1].match(/\b(?:720|1080|2160)p\b/i)?.[0].toLowerCase() !== candidate.quality) return null;
  return file[1];
}

async function resolveEpisode(candidate, fetchImpl, signal) {
  let url = candidate.url;
  if (tokenLink.test(url)) {
    const redirect = await fetchImpl(url, { method: "HEAD", redirect: "manual", signal });
    if (![301, 302, 303, 307, 308].includes(redirect.status)) return null;
    url = redirect.headers.get("location") || "";
  }
  // Only follow the publisher's direct, permanent filenames. Never save the opaque article token.
  const fileName = directFile(url, candidate);
  if (!fileName) return null;
  return { ...candidate, url, fileName, season: 1, sourceProvider: "wizardingcenter",
    sourceUrl: SOURCE, mediaKind: "video", release: null,
    label: "S01E0" + candidate.episode + " / " + candidate.quality + " / Wizarding Center" };
}

async function verifyFile(link, previous, fetchImpl, signal) {
  const options = { redirect: "manual", headers: { Range: "bytes=524288-524291" } };
  let result = await fetchImpl(link.url, { ...options, method: "HEAD", signal: signal(8000) });
  // Some origins reject HEAD for an otherwise working file. Only mark a
  // formerly verified URL unavailable after an independent ranged GET agrees.
  const confirmMissing = previous && [404, 410].includes(result.status);
  if (confirmMissing || [200, 405, 501].includes(result.status)) {
    result = await fetchImpl(link.url, { ...options, method: "GET", signal: signal(8000) });
    await result.body?.cancel();
    if (confirmMissing && [404, 410].includes(result.status)) return { ...previous, unavailableAt: new Date().toISOString() };
  }
  const total = Number(result.headers.get("content-range")?.match(/^bytes 524288-524291\/(\d+)$/i)?.[1]);
  if (result.status !== 206 || Number(result.headers.get("content-length")) !== 4 ||
      !Number.isSafeInteger(total) || total < 8 * 1024 ** 2 ||
      !/^(?:application\/octet-stream|video\/(?:mp4|x-matroska))(?:;|$)/i.test(result.headers.get("content-type") || "")) return null;
  const verified = { ...link, verifiedAt: new Date().toISOString() };
  delete verified.unavailableAt;
  return validAlternativeLink(verified) ? verified : null;
}

export async function refreshWizardingCenter({ fetchImpl = fetch,
  output = path.join(process.env.VOD_DATA_DIR || "public/data", "alternative-source-links.json") } = {}) {
  const deadline = Math.min(Number(process.env.MAINTENANCE_DEADLINE) || Infinity, Date.now() + 60000);
  const signal = ms => AbortSignal.timeout(Math.max(0, Math.min(ms, deadline - Date.now())));
  let previous;
  try { previous = JSON.parse(await readFile(output, "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  if (previous !== undefined && (previous?.version !== 1 || !previous.items || typeof previous.items !== "object" || Array.isArray(previous.items))) {
    throw new Error("Unexpected alternative link snapshot");
  }
  const prior = new Map();
  for (const link of previous?.items?.[ID]?.links ?? []) {
    if (link.sourceProvider === "wizardingcenter" && link.season === 1 && link.sourceUrl === SOURCE &&
        validAlternativeLink(link) && directFile(link.url, link)) prior.set(link.url, link);
  }
  let candidates = [], articleAvailable = true;
  try { candidates = parseWizardingEpisodes(await readArticle(fetchImpl, signal(15000))); }
  catch (error) {
    if (!prior.size) throw error;
    articleAvailable = false;
  }
  const files = new Map();
  let resolved = 0;
  for (const candidate of candidates) {
    if (Date.now() >= deadline) break;
    const link = await resolveEpisode(candidate, fetchImpl, signal(8000)).catch(() => null);
    if (link) { resolved++; files.set(link.url, link); }
  }
  // Recheck cached filenames even when the listing is temporarily offline.
  // A later positive probe clears an earlier exact-file failure.
  for (const [url, link] of prior) if (!files.has(url)) files.set(url, link);
  const links = [];
  let unavailable = 0;
  for (const [url, link] of files) {
    if (Date.now() >= deadline) break;
    const update = await verifyFile(link, prior.get(url), fetchImpl, signal).catch(() => null);
    if (update) {
      if (update.unavailableAt) unavailable++;
      links.push(update);
    }
  }
  if (!links.length) throw new Error("No Wizarding Center episodes passed the range check");
  await writeJsonAtomic(output, mergeAlternativeSourceUpdates(previous, { version: 1, items: { [ID]: { links } } }));
  return { source: SOURCE, articleAvailable, candidates: candidates.length, unresolved: candidates.length - resolved, checkedFiles: files.size,
    verified: links.length - unavailable, unavailable, unverified: files.size - links.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  refreshWizardingCenter().then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

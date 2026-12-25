import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mergeAlternativeSourceUpdates, validAlternativeLink } from "../lib/alternative-source-links.mjs";
import { writeJsonAtomic } from "./atomic-json.mjs";
import { plainText } from "./moviesho-source-lib.mjs";

export const SOURCE = "https://wizardingcenter.com/articles/news/hp-tv-series/harry-potter-tv-show-s1-download/";
const ID = "tt13918446";
const digits = text => text.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15));
const classes = attrs => attrs.match(/(?:^|\s)class\s*=\s*["']([^"']+)["']/i)?.[1].split(/\s+/) || [];

export function parseWizardingEpisodes(html) {
  const links = new Map();
  for (const [, attrs, body] of html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<details\b([^>]*)>([\s\S]*?)<\/details>/gi)) {
    const card = classes(attrs);
    if (!card.includes("wc-hp-ep-card") || card.includes("wc-hp-soon")) continue;
    const title = body.match(/<span\b[^>]*class=["']wc-hp-ep-title["'][^>]*>([^<]+)<\/span>/i)?.[1] || "";
    const episode = Number(digits(plainText(title)).match(/^قسمت\s+0?([1-8])$/u)?.[1]);
    if (!episode) continue;
    // Each card contains all three badge labels, even when hidden by CSS.
    const group = card.includes("wc-hp-raw") ? "Original" : "SoftSub";
    for (const [, button, label] of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const flags = classes(button);
      if (!flags.includes("wc-hp-btn-primary") || flags.includes("wc-hp-btn-disabled") || /aria-disabled=["']true/i.test(button)) continue;
      const url = button.match(/\shref\s*=\s*["'](https:\/\/wizardingcenter\.com\/\?wc_dl_media=[\w-]{1,1024})["']/i)?.[1];
      const quality = digits(plainText(label)).match(/\b(?:720|1080|2160)p\b/i)?.[0].toLowerCase();
      if (!url || !quality) continue;
      const size = plainText(label).match(/\b[\d.]+\s*(?:MB|GB)\b/i)?.[0] || null;
      links.set(episode + ":" + quality, { episode, quality, group, size, url });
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

async function verifyEpisode(candidate, fetchImpl, signal) {
  const options = { method: "HEAD", redirect: "manual", signal };
  const redirect = await fetchImpl(candidate.url, options);
  if (![301, 302, 303, 307, 308].includes(redirect.status)) return null;
  const url = redirect.headers.get("location") || "";
  // Only follow the publisher's direct, permanent filenames. Never save the opaque article token.
  const file = url.match(/^https:\/\/downloads\.wizardingcenter\.com\/(Harry\.Potter\.and\.the\.Philosophers\.Stone\.S01E0([1-8])\.[\w.-]{1,200}\.(?:mp4|mkv))$/i);
  if (!file || Number(file[2]) !== candidate.episode || file[1].match(/\b(?:720|1080|2160)p\b/i)?.[0].toLowerCase() !== candidate.quality) return null;
  const link = { ...candidate, url, fileName: file[1], season: 1, sourceProvider: "wizardingcenter",
    sourceUrl: SOURCE, mediaKind: "video", release: null,
    label: "S01E0" + candidate.episode + " / " + candidate.quality + " / Wizarding Center" };
  const result = await fetchImpl(url, { ...options, headers: { Range: "bytes=524288-524291" } });
  const total = Number(result.headers.get("content-range")?.match(/^bytes 524288-524291\/(\d+)$/i)?.[1]);
  if (result.status !== 206 || Number(result.headers.get("content-length")) !== 4 ||
      !Number.isSafeInteger(total) || total < 8 * 1024 ** 2 ||
      !/^(?:application\/octet-stream|video\/(?:mp4|x-matroska))(?:;|$)/i.test(result.headers.get("content-type") || "")) return null;
  link.verifiedAt = new Date().toISOString();
  return validAlternativeLink(link) ? link : null;
}

export async function refreshWizardingCenter({ fetchImpl = fetch,
  output = path.join(process.env.VOD_DATA_DIR || "public/data", "alternative-source-links.json") } = {}) {
  const deadline = Math.min(Number(process.env.MAINTENANCE_DEADLINE) || Infinity, Date.now() + 60000);
  const signal = ms => AbortSignal.timeout(Math.max(0, Math.min(ms, deadline - Date.now())));
  const candidates = parseWizardingEpisodes(await readArticle(fetchImpl, signal(15000)));
  const links = [];
  for (const candidate of candidates) {
    if (Date.now() >= deadline) break;
    const verified = await verifyEpisode(candidate, fetchImpl, signal(8000)).catch(() => null);
    if (verified) links.push(verified);
  }
  if (!links.length) throw new Error("No Wizarding Center episodes passed the range check");
  let previous;
  try { previous = JSON.parse(await readFile(output, "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  if (previous !== undefined && (previous?.version !== 1 || !previous.items || typeof previous.items !== "object" || Array.isArray(previous.items))) {
    throw new Error("Unexpected alternative link snapshot");
  }
  await writeJsonAtomic(output, mergeAlternativeSourceUpdates(previous, { version: 1, items: { [ID]: { links } } }));
  return { source: SOURCE, candidates: candidates.length, verified: links.length, unverified: candidates.length - links.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  refreshWizardingCenter().then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

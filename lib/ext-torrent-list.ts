import { torrentAnchors } from "./torrent-directory";
import { parseTorrentLink, type ImportedTorrent } from "./torrent-links";
import { searchText } from "./typo-search";

// EXT's canonical result URLs generally use English movie names.
const aliases = new Map([
  ["هری پاتر", "harry potter"], ["هریپاتر", "harry potter"], ["हैरी पॉटर", "harry potter"],
  ["دانگل", "dangal"], ["दंगल", "dangal"], ["بتمن", "batman"], ["آواتار", "avatar"],
  ["بین ستاره ای", "interstellar"], ["میان ستاره ای", "interstellar"],
  ["رستگاری در شاوشنک", "shawshank redemption"], ["شاوشنک", "shawshank"],
  ["پدرخوانده", "godfather"], ["پدر خوانده", "godfather"], ["شوالیهٔ تاریکی", "dark knight"],
  ["ارباب حلقه‌ها بازگشت پادشاه", "return of the king"], ["بازگشت پادشاه", "return of the king"],
  ["داستان عامه‌پسند", "pulp fiction"], ["پالپ فیکشن", "pulp fiction"],
  ["مردود کلاس دوازدهم", "12th fail"], ["12वीं फ़ेल", "12th fail"], ["ادیسه", "odyssey"],
  ["द शॉशैंक रिडेम्प्शन", "shawshank redemption"], ["द गॉडफ़ादर", "godfather"],
  ["द डार्क नाइट", "dark knight"], ["द रिटर्न ऑफ़ द किंग", "return of the king"], ["पल्प फ़िक्शन", "pulp fiction"],
  ["دبیان", "debian"], ["اوبونتو", "ubuntu"], ["لینوکس", "linux"],
].map(([name, title]) => [searchText(name), title]));

export function extQuery(input: string) {
  const normalized = searchText(input);
  for (const [name, title] of aliases) {
    if (normalized === name || normalized.startsWith(name + " ")) return title + normalized.slice(name.length);
  }
  return input;
}

// Parse links, never markup or script content. EXT detail URLs contain their
// display title and numeric release ID. Do not follow links from the listing.
export function extEntries(links: Iterable<string>, limit = 500) {
  const items = new Map<string, ImportedTorrent>();
  for (const link of links) {
    const raw = link.trim();
    if (!/^(?:https:\/\/ext\.to)?\/(?!\/)/i.test(raw)) continue;
    const entry = parseTorrentLink(raw.startsWith("/") ? "https://ext.to" + raw : raw);
    if (entry?.kind !== "ext" || /\b(?:xxx|porn|hentai|nsfw|adult)\b/i.test(entry.title)) continue;
    const release = /-(\d+)\/$/.exec(entry.url)?.[1];
    if (!release || items.has(release)) continue;
    items.set(release, entry);
    if (items.size >= limit) break;
  }
  return [...items.values()];
}

export function parseExtListing(text: string) {
  if (text.length > 2_000_000) throw Error("EXT listing too large");
  const links = [...(text.includes("<") ? torrentAnchors(text) : text.split(/\s+/))];
  const entries = extEntries(links);
  const statistics = new Map<string,{seeders?:number;leechers?:number}>();
  const number = (raw:string|undefined) => {
    if(!raw)return;
    const value=raw.trim().replace(/,/g,"");
    if(!/^\d{1,9}$/.test(value))return;
    return Number(value);
  };
  // Only accept explicitly labelled numbers in the same result row.
  for(const match of text.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)){
    const row=match[1], candidates=extEntries(torrentAnchors(row));
    if(candidates.length!==1)continue;
    const read=(name:string)=>number(row.match(new RegExp('data-'+name+'=["\']([0-9,]+)["\']','i'))?.[1] ??
      row.match(new RegExp('<(?:td|span)\\b[^>]*class=["\'][^"\']*\\b'+name+'\\b[^"\']*["\'][^>]*>\\s*([0-9,]+)\\s*<','i'))?.[1]);
    const seeders=read("seeders"), leechers=read("leechers");
    if(seeders!==undefined||leechers!==undefined)statistics.set(candidates[0].id,{seeders,leechers});
  }
  const files = new Map<string, Set<string>>();
  for (const raw of links) {
    const url = raw.startsWith("/") && !raw.startsWith("//") ? "https://ext.to" + raw : raw;
    const file = parseTorrentLink(url);
    if (file?.kind !== "file") continue;
    const release = /(?:[-_/])(\d+)\.torrent$/i.exec(file.url)?.[1];
    if (!release) continue;
    const urls = files.get(release) ?? new Set<string>();
    urls.add(file.url); files.set(release, urls);
  }
  return entries.map(entry => {
    const release = /-(\d+)\/$/.exec(entry.url)?.[1];
    const urls = release ? files.get(release) : undefined;
    return { ...entry, ...statistics.get(entry.id), ...(urls?.size === 1 ? {directUrl:[...urls][0]}:{}) };
  });
}

/** Read public .torrent links advertised on a single canonical details page.
 * A unique file is required. Never infer a download endpoint from a slug. */
export function parseExtDirectFile(html: string, pageUrl: string) {
  if (html.length > 2_000_000 || /cf-chl-|challenge-platform|<title>\s*Just a moment/i.test(html)) return;
  const page = parseTorrentLink(pageUrl);
  if (page?.kind !== "ext") return;
  const candidates = new Set<string>();
  for (const raw of torrentAnchors(html)) {
    try {
      if (raw.startsWith("//") || !/\.torrent$/i.test(raw)) continue;
      const url = raw.startsWith("/") ? "https://ext.to" + raw : raw;
      const candidate = parseTorrentLink(url);
      if (candidate?.kind === "file") candidates.add(candidate.url);
    } catch { /* Invalid reference. */ }
  }
  if (candidates.size === 1) return candidates.values().next().value;
}

export function searchExtEntries(entries: ImportedTorrent[], query: string, limit = 50) {
  const phrase = searchText(extQuery(query));
  if (!phrase) return [];
  const terms = phrase.split(" ");
  const matches: ImportedTorrent[] = [];
  for (const entry of entries) {
    const title = searchText(entry.title);
    const words = title.split(" ");
    if (terms.every(term => words.some(word => word === term || (term.length >= 3 && word.startsWith(term))))) {
      matches.push(entry);
      if (matches.length >= limit) break;
    }
  }
  return matches;
}

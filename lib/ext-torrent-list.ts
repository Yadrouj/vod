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
  return extEntries(text.includes("<") ? torrentAnchors(text) : text.split(/\s+/));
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

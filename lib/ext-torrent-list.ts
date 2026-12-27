import { torrentAnchors } from "./torrent-directory";
import { parseTorrentLink, stripTorrentCommand, type ImportedTorrent } from "./torrent-links";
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
  ["جدایی نادر از سیمین", "a separation"], ["بچه‌های آسمان", "children of heaven"],
  ["طعم گیلاس", "taste of cherry"], ["رنگ خدا", "color of paradise"], ["خانه دوست کجاست", "where is the friend"],
  ["عنکبوت مقدس", "holy spider"], ["متری شیش و نیم", "just 6"], ["پرونده تهران", "tehran"],
  ["تهران", "tehran"], ["پرسپولیس", "persepolis"], ["کلوز آپ", "close up"],
  ["اینسپشن", "inception"], ["تلقین", "inception"], ["آغاز", "inception"], ["مین", "mine"],
  ["تایتانیک", "titanic"], ["ماتریکس", "matrix"], ["اوپنهایمر", "oppenheimer"],
  ["باربی", "barbie"], ["تل ماسه", "dune"], ["جان ویک", "john wick"], ["جنگ ستارگان", "star wars"],
  ["بازی تاج و تخت", "game of thrones"], ["بازی تاج و تخت‌ها", "game of thrones"],
  ["گیم اف ترونز", "game of thrones"], ["برکینگ بد", "breaking bad"], ["بریکینگ بد", "breaking bad"],
  ["چیزهای عجیب", "stranger things"], ["اتفاقات عجیب", "stranger things"], ["بازی مرکب", "squid game"],
  ["آخرین بازمانده از ما", "the last of us"], ["سرقت پول", "money heist"], ["خانه کاغذی", "money heist"],
  ["ارباب حلقه‌ها", "lord of the rings"], ["مرد عنکبوتی", "spider man"], ["باشگاه مبارزه", "fight club"],
  ["سه احمق", "3 idiots"], ["سه کله پوک", "3 idiots"], ["جوان", "jawan"], ["پاتان", "pathaan"],
  ["डंकी", "dunki"], ["जवान", "jawan"], ["पठान", "pathaan"], ["बाहुबली", "baahubali"],
  ["थ्री इडियट्स", "3 idiots"], ["3 इडियट्स", "3 idiots"], ["मिर्ज़ापुर", "mirzapur"],
  ["पंचायत", "panchayat"], ["शोले", "sholay"], ["पुष्पा", "pushpa"], ["लगान", "lagaan"],
  ["हैरी पोटर", "harry potter"], ["इंटरस्टेलर", "interstellar"], ["इंसेप्शन", "inception"],
  ["tt3707104", "mine 2016"], ["tt1375666", "inception 2010"], ["tt0816692", "interstellar 2014"],
  ["tt0111161", "shawshank redemption"], ["tt0068646", "godfather 1972"],
  ["tt0903747", "breaking bad"], ["tt0944947", "game of thrones"], ["tt4574334", "stranger things"],
].map(([name, title]) => [searchText(name), title]));

// Both the user and the release name can use S1, S01, S1 E2 or a written
// season and episode. searchText has already normalized digits and vowel marks.
function episodeText(value: string) {
  return value.replace(/(^| )(?:s|فصل|season|सजन) ?(\d{1,2})(?: ?(?:e|ep|قسمت|episode|एपसड) ?(\d{1,3}))?(?= |$)/gu,
    (_, space, season, episode) => space + "s" + season.padStart(2, "0") + (episode ? "e" + episode.padStart(2, "0") : ""));
}

export function extQuery(input: string) {
  const normalized = episodeText(searchText(stripTorrentCommand(input.trim())))
    .replace(/^(?:(?:دانلود|تورنت|فایل|سریال|فیلم|download|ext to) )+/u, "");
  if (!normalized) return input;
  // Prefer a complete title when one translation is a prefix of another.
  const exact = aliases.get(normalized);
  if (exact) return exact;
  for (const [name, title] of aliases) {
    if (normalized.startsWith(name + " ")) return title + normalized.slice(name.length);
  }
  return normalized;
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
  const statistics = new Map<string, Pick<ImportedTorrent, "seeders" | "leechers" | "category" | "sizeLabel">>();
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
    const data: Pick<ImportedTorrent, "seeders" | "leechers" | "category" | "sizeLabel"> = {};
    for (const [field, names] of [["seeders", "seeders|seeds"], ["leechers", "leechers|leechs|leeches"]] as const) {
      const count = number(row.match(new RegExp('\\bdata-(?:'+names+')=["\']([0-9,]+)["\']','i'))?.[1] ??
        row.match(new RegExp('<(?:td|span)\\b[^>]*(?:class|data-label|data-title)=["\'][^"\']*\\b(?:'+names+')\\b[^"\']*["\'][^>]*>\\s*([0-9,]+)\\s*<','i'))?.[1]);
      if (count !== undefined) data[field] = count;
    }
    const plain = row.replace(/<[^>]*>/g, " ").replace(/&nbsp;|\s+/gi, " ");
    const category = /Posted in\s+(Movies|TV|Apps)\b/i.exec(plain)?.[1];
    if (category) data.category = /^apps$/i.test(category) ? "software" : "movies";
    for (const cell of row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td\s*>/gi)) {
      const label = cell[1].replace(/<[^>]*>/g, " ").replace(/&nbsp;|\s+/gi, " ").trim();
      const count = /^(Seeds|Seeders|Leechs|Leeches|Leechers)\s+([0-9,]+)$/i.exec(label);
      if (count) data[/^s/i.test(count[1]) ? "seeders" : "leechers"] = number(count[2]);
      const size = /^Size\s+([\d.]{1,9}\s+[KMGT]B)$/i.exec(label);
      if (size) data.sizeLabel = size[1];
    }
    statistics.set(candidates[0].id, data);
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
    const title = episodeText(searchText(entry.title));
    const words = title.split(" ");
    if (terms.every(term => words.some(word => word === term ||
      (term.length >= 3 && word.startsWith(term) && !/^s\d{2}e\d+$/.test(term))))) {
      matches.push(entry);
      if (matches.length >= limit) break;
    }
  }
  return matches;
}

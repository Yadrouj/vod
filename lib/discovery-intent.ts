import { facetValue } from "./catalog-facets.mjs";
import type { DiscoverKind } from "./discover-links";
import { searchText } from "./typo-search";

// Aliases describe a catalog field or playlist, never a claim about a title.
const formats = new Map<string, DiscoverKind>();
for (const [kind, names] of [
  ["film", "film films movie movies cinema فیلم فیلمی فیلمهای سینمایی"],
  ["series", "series show shows serial سریال سریالی مجموعه"],
  ["music", "music song songs track tracks singer آهنگ آهنگی آهنگهایی آهنگهای آهنگای موسیقی موزیک ترانه خواننده"],
] as const) for (const word of searchText(names).split(" ")) formats.set(word, kind);

const fillers = new Set(searchText(
  "a an the me give i want please find recommend suggest for to and from by in with about some my on watch listen something tonight " +
  "where into that who is was his her their they of through inside this can you at " +
  "یه یک میخوام میخوامش می خوام خواهم دنبال بده بدهید معرفی کن پیشنهاد بگو لطفا برام برای من با و از تو در " +
  "ها های هایی ی ای به مورد درباره درمورد که داستان امشب پخش ببینم گوش بدم داره هست هستش اون رو را این اسم یادم نیست دنبال",
).split(" "));

const genres = new Map<string, string[]>();
for (const [values, names] of [
  [["Comedy"], "funny comedies طنز بامزه"],
  [["Horror"], "scary ترس"],
  [["Romance"], "romantic رمانتیک"],
  [["Mystery", "Crime"], "detective کارآگاهی"],
  [["Mystery", "Thriller", "Crime"], "dark تاریک"],
  [["Drama", "Romance"], "emotional احساسی"],
  [["Thriller", "Action"], "exciting tense هیجانی"],
  [["Comedy", "Family"], "cozy uplifting feelgood شاد"],
  [["Animation"], "animated cartoon"],
  [["Sci-Fi"], "scifi"],
  [["Adventure"], "adventurous ماجراجویانه"],
  [["Family"], "kids children بچه کودک"],
] as const) for (const word of searchText(names).split(" ")) genres.set(word, [...values]);

// Keys are IDs from music-mood-playlists.json. Each group is a set of alternatives.
const moods = new Map<string, string[]>();
for (const [ids, names] of [
  [["road", "travel", "driving"], "trip travel driving drive road roadtrip سفر جاده ماشین رانندگی مسافرت"],
  [["calm", "Chill"], "calm chill relaxing peaceful mellow آرام آروم آرامش ملایم"],
  [["focus"], "study studying focus concentration work درس مطالعه تمرکز کار"],
  [["workout", "exciting"], "workout gym running باشگاه ورزش ورزشی دویدن پرانرژی"],
  [["party", "exciting", "electronic"], "party dance happy رقص مهمانی مهمونی شاد پارتی"],
  [["sad"], "sad melancholy heartbreak غمگین غم دلتنگی"],
  [["sleep"], "sleep bedtime خواب"],
  [["romance"], "romantic romance love عاشقانه احساسی"],
  [["nostalgia", "persian-classics"], "old nostalgic nostalgia classics قدیمی نوستالژی"],
  [["rain"], "rain rainy باران بارونی بارانی"],
  [["instrumental"], "instrumental بیکلام"],
  [["classical"], "classical کلاسیک"],
  [["jazz"], "jazz جاز"],
  [["rock"], "rock راک"],
  [["persian-remix"], "remix ریمیکس"],
  [["persian-pop", "Pop"], "pop پاپ"],
  [["cinema"], "soundtrack سینما"],
] as const) for (const word of searchText(names).split(" ")) moods.set(word, [...ids]);

const origin = new Map([
  ["iranian", "Iran"], ["ایرانی", "Iran"], ["american", "United States"], ["امریکایی", "United States"],
  ["korean", "South Korea"], ["کره", "South Korea"],
  ["indian", "India"], ["هندی", "India"], ["british", "United Kingdom"], ["بریتانیایی", "United Kingdom"],
  ["japanese", "Japan"], ["ژاپنی", "Japan"], ["turkish", "Turkey"], ["ترکی", "Turkey"],
]);

export function discoverIntent(query: string, filter: DiscoverKind) {
  const raw = searchText(query).replace(/^show me /, "");
  const words = raw.replace(/\b(?:sci fi|science fiction)\b|علمی تخیلی/g, "scifi")
    .replace(/\btime travel(?:ling|ing)?\b|سفر (?:در|به) زمان/g, "timetravel")
    .replace(/\bfeel good\b|حال خوب/g, "feelgood")
    .replace(/\broad trip\b/g, "roadtrip").replace(/\brainy day\b/g, "rainy")
    .replace(/هیجان انگیز/g, "هیجانی").replace(/بی کلام/g, "بیکلام")
    .replace(/خنده دار/g, "بامزه").replace(/کره ای/g, "کره").replace(/شبیه سازی/g, "شبیهسازی").split(" ");
  const requested = words.map(word => formats.get(word)).find(Boolean);
  const kind = filter === "all" ? requested || filter : filter;
  const conflict = filter !== "all" && requested && requested !== filter;
  const terms: string[] = [], genreGroups: string[][] = [], moodGroups: string[][] = [];
  let country = "", language = "", earliest = 0, latest = 0, maxMinutes = 0;
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (!word || formats.has(word)) continue;
    if (/^(19|20)\d\d$/.test(word)) {
      const year = Number(word);
      const prev = words[i - 1] === "از" ? words[i - 2] : words[i - 1];
      if (prev === "after" || prev === "بعد") earliest = year + 1;
      else if (prev === "before" || prev === "قبل") latest = year - 1;
      else if (prev === "since") earliest = year;
      else earliest = latest = year;
      continue;
    }
    if (["under", "زیر"].includes(word) && /^\d{1,3}$/.test(words[i + 1])) {
      maxMinutes = Number(words[++i]);
      if (["hours", "hour", "ساعت"].includes(words[i + 1])) { maxMinutes *= 60; i++; }
      else if (["minutes", "minute", "min", "دقیقه"].includes(words[i + 1])) i++;
      continue;
    }
    if (["after", "since", "before", "بعد", "قبل"].includes(word) || fillers.has(word)) continue;
    const mood = kind !== "music" && kind !== "all" && word === "خواب" ? undefined : moods.get(word);
    const genre = facetValue("genre", word);
    const group = genres.get(word) || (genre ? [genre] : null);
    if (mood || group) {
      if (group) genreGroups.push(group);
      if (mood && !moodGroups.some(tags => tags === mood)) moodGroups.push(mood);
      continue;
    }
    // Two-letter region codes also mean ordinary words, e.g. "up" and "it".
    const place = origin.get(word) || (word.length > 3 && facetValue("country", word));
    if (place) { country = place; continue; }
    const lang = word.length > 3 && facetValue("language", word);
    if (lang) { language = lang; continue; }
    if (word.length > 1 && !terms.includes(word)) terms.push(word);
  }
  // A duration in a cross-catalog prompt normally describes a film, not
  // an individual episode. Explicit series searches keep episode runtimes.
  const video = kind !== "music" && (!moodGroups.length || !!genreGroups.length);
  const music = (kind === "all" || kind === "music") && !maxMinutes && (!genreGroups.length || !!moodGroups.length);
  const valid = !conflict && terms.length <= 12 && Boolean(terms.length || genreGroups.length ||
    moodGroups.length || country || language || earliest || latest || maxMinutes);
  return { raw, kind: maxMinutes && kind === "all" ? "film" : kind, terms, genreGroups, moodGroups, country, language, earliest, latest, maxMinutes,
    video: valid && video, music: valid && music };
}

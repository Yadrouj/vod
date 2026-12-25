import { facetValue } from "./catalog-facets.mjs";
import type { DiscoverKind } from "./discover-links";
import { correctedPlotWord, extractPlot } from "./discovery-vectors";
import { searchText } from "./typo-search";

// Aliases describe a catalog field or playlist, never a claim about a title.
const formats = new Map<string, DiscoverKind>();
for (const [kind, names] of [
  ["film", "film films movie movies cinema flick فیلم فیلمی فیلمه فیلمیه فیلمها فیلمای فیلمهای سینمایی"],
  ["series", "series show shows serial سریال سریالی سریاله سریالیه سریالهای سریالای مجموعه"],
  ["music", "music song songs track tracks singer tunes playlist آهنگ آهنگی آهنگه آهنگهایی آهنگهای آهنگای موسیقی موزیک ترانه خواننده پلیلیست"],
] as const) for (const word of searchText(names).split(" ")) formats.set(word, kind);

const fillers = new Set(searchText(
  "a an the me give i want please find recommend suggest try for to and from by in with about some my on watch listen something tonight " +
  "where into that who is was his her their they of through inside this can you at it its looking search " +
  "remember forgot cant name title called plot scene there he she other peoples people someone guy goes go " +
  "went gets get enters enter while using help would could any like id im we our good best very really maybe " +
  "stuff things one only makes make does doing do out what saw see watching play listening feel " +
  "یه یک میخوام میخوامش می خوام خواهم دنبال بده بدهید معرفی کن کنید پیشنهاد بگو لطفا برام برای من با و از تو در " +
  "ها های هایی ی ای به مورد درباره درمورد که داستان امشب پخش ببینم گوش بدم داره هست هستش اون رو را این اسم یادم نیست " +
  "توش توی توشون تویی میره میرن میرفت رفت می رود روند بره برن رفته میشه شه شن میشن شد میشد " +
  "بود بوده بودن دیدم چیه کدوم پیداش پیدا اسمش فکر کنم نمیدونم دونم یادمه قدری خیلی خوب قشنگ عالی جالب بهترین " +
  "میکنه کنه میکنن کنن میکند کند کنند دارن داشت دلم بقیه دیگران مردم ادم ادما کسی نفر طرف چیز چیزی یکی " +
  "وارد چند تا واسه حال هوای فضای صحنه سکانس کردن میکرد میکردن موقع هنگام زمانیکه باهاش", Infinity,
).split(" "));
const storyFillers = new Set(searchText(
  "realizes discovers finds ends world lives life stays left turns were start starts making named two land swimming " +
  "متوجه میفهمه فهمه میسازه سازه میساخت میمونه مونه میموند میبرد میبره میبرن بری میاد دنیا دنیای زندگی سر",
).split(" "));

const genres = new Map<string, string[]>();
for (const [values, names] of [
  [["Comedy"], "funny comedies طنز بامزه"],
  [["Horror"], "scary creepy spooky ترس وحشت ترسناکه"],
  [["Romance"], "romantic رمانتیک"],
  [["Mystery", "Crime"], "کارآگاهی"],
  [["Mystery", "Thriller", "Crime"], "dark تاریک"],
  [["Drama", "Romance"], "emotional احساسی"],
  [["Thriller", "Action"], "exciting tense suspenseful هیجانی پرهیجان"],
  [["Comedy", "Family"], "cozy cosy uplifting feelgood heartwarming شاد مفرح"],
  [["Animation"], "animated cartoon"],
  [["Sci-Fi"], "scifi تخیلی"],
  [["Adventure"], "adventurous ماجراجویانه"],
  [["Family"], "kids children بچه کودک خانوادگی"],
] as const) for (const word of searchText(names).split(" ")) genres.set(word, [...values]);

// Keep natural-language aliases separate from the tags used as evidence.
// Both the playlist snapshot and the tracks themselves contain real mood tags.
const moods = new Map<string, string>();
const evidence = new Map<string, string>();
export const moodLabels = new Map<string, string>();
for (const [dimension, fa, aliases, tags] of [
  ["Road trip", "جاده", "trip travel driving drive road roadtrip سفر جاده ماشین رانندگی مسافرت", "road|travel|driving|مسافرت و جاده|مود ماشین|Travel & Trip|سفر"],
  ["Calm", "آرام", "calm calming chill relaxing relax unwinding unwind soothing quiet peaceful mellow ambient آرام آروم آرامش ملایم ریلکس", "calm|chill|chillout|ambient"],
  ["Focus", "تمرکز", "study studying focus concentrate concentration work working coding reading درس مطالعه تمرکز کار", "focus"],
  ["Workout", "ورزش", "workout gym running exercise training energetic باشگاه ورزش ورزشی دویدن پرانرژی", "workout|exciting"],
  ["Party", "مهمانی", "party dancing dance happy upbeat رقص مهمانی مهمونی شاد پارتی", "party|dance & party|رقص و پارتی"],
  ["Sad", "غمگین", "sad melancholy heartbreak breakup غمگین غم دلتنگی دپ", "sad"],
  ["Sleep", "خواب", "sleep sleeping bedtime خواب", "sleep"],
  ["Romance", "عاشقانه", "romantic romance love عاشقانه احساسی", "romance|عاشقانه"],
  ["Nostalgia", "نوستالژی", "old nostalgic nostalgia classics قدیمی نوستالژی خاطره", "nostalgia|persian-classics|نوستالژی|خاطره‌انگیز"],
  ["Instagram", "اینستاگرام", "instagram reels اینستاگرام ریلز اینستاگرامی", "اینستاگرام|Instagram Trends"],
  ["Trending", "ترند", "trending viral ترند", "ترند فارسی"],
  ["Music video", "موزیک‌ویدیو", "musicvideo موزیکویدیو", "موزیک‌ویدیو"],
  ["Rain", "باران", "rain rainy بارون باران بارونی بارانی", "rain"],
  ["Instrumental", "بی‌کلام", "instrumental instrumentals بیکلام", "instrumental"],
  ["Classical", "کلاسیک", "classical کلاسیک", "classical|modern classical|neoclassical"],
  ["Jazz", "جاز", "jazz جاز جز", "jazz|contemporary jazz|nu jazz|jazz fusion"],
  ["Rock", "راک", "rock راک", "rock|classic rock|post-rock"],
  ["Remix", "ریمیکس", "remix ریمیکس", "persian-remix|ریمیکس"],
  ["Pop", "پاپ", "pop پاپ", "persian-pop|pop|پاپ"],
  ["Lo-fi", "لوفای", "lofi لوفای", "lo-fi"],
  ["Electronic", "الکترونیک", "electronic الکترونیک", "electronic"],
  ["Soundtrack", "موسیقی متن", "soundtrack soundtracks موسیقیمتن", "cinema|soundtrack|film score"],
]) {
  moodLabels.set(dimension, fa);
  for (const word of searchText(aliases).split(" ")) moods.set(word, dimension);
  for (const tag of tags.split("|")) evidence.set(searchText(tag), dimension);
}

export function musicFeatures(tags: Iterable<string>) {
  const features = new Set<string>();
  for (const tag of tags) {
    const feature = evidence.get(searchText(tag));
    if (feature) features.add(feature);
  }
  return features;
}

const origin = new Map([
  ["iranian", "Iran"], ["ایرانی", "Iran"], ["american", "United States"], ["امریکایی", "United States"],
  ["korean", "South Korea"], ["کره", "South Korea"],
  ["indian", "India"], ["هندی", "India"], ["british", "United Kingdom"], ["بریتانیایی", "United Kingdom"],
  ["japanese", "Japan"], ["ژاپنی", "Japan"], ["turkish", "Turkey"], ["ترکی", "Turkey"],
]);

export function discoverIntent(query: string, filter: DiscoverKind) {
  const raw = searchText(query, 160).replace(/^(?:(?:can|could) you )?show me /, "");
  const prompt = raw.replace(/\b(?:sci fi|science fiction)\b|علمی تخیلی/g, "scifi")
    .replace(/\bfeel good\b|حال خوب/g, "feelgood")
    .replace(/\b(?:for (?:the |my )?(?:kids|children)|with (?:my |the )?family)\b|با خانواده|برای بچه ها/g, "family")
    .replace(/\b(?:less than|shorter than)\b|کمتر از|کوتاه تر از/g, "under")
    .replace(/\b(?:one|an) hour\b|یک ساعت|یه ساعت/g, "1 hour")
    .replace(/\btwo hours\b|دو ساعت/g, "2 hours")
    .replace(/\b(?:(?:long )?road trip|long drive)\b/g, "roadtrip").replace(/\brainy (?:day|night|evening|weather)\b/g, "rainy")
    .replace(/\bserial killer\b/g, "killer")
    .replace(/درس (?:میخونم|می خونم|خوندن|خواندن)/g, "مطالعه").replace(/پر انرژی/g, "پرانرژی")
    .replace(/ارامش ?بخش/g, "ارامش").replace(/خواب راحت|اخر شب/g, "خواب")
    .replace(/\bmusic videos?\b|موزیک ?ویدیو/g, "music musicvideo")
    .replace(/خاطره انگیز/g, "خاطره")
    .replace(/\blo fi\b|لو فای/g, "lofi").replace(/هیجان انگیز/g, "هیجانی")
    .replace(/\b(?:no|without) (?:lyrics|vocals|words)\b|(?:بی|بدون) کلام/g, "بیکلام")
    .replace(/موسیقی متن(?: فیلم)?/g, "موسیقیمتن").replace(/پلی لیست/g, "پلیلیست")
    .replace(/خنده دار/g, "بامزه").replace(/کره (?:ای|جنوبی)|\bsouth korean\b/g, "کره")
    .replace(/\b(?:but |and )?(?:nothing|not|no|without|except)\b|غیر از|به جز|بدون|ولی نه/g, "exclude")
    .replace(/(?:^| )([^ ]+) (?:نباشه|نباشد|نمیخوام|نمی خوام)(?= |$)/g, " exclude $1");
  const tokens = prompt.split(" ");
  const requested = tokens.map(word => formats.get(word)).find(Boolean);
  const kind = filter === "all" ? requested ?? filter : filter;
  const conflict = filter !== "all" && requested && requested !== filter;
  const likelyMusic = kind === "music" || kind === "all" && tokens.some(word => moods.has(word) &&
    !genres.has(word) && !facetValue("genre", word) && !["خواب", "travel", "سفر", "ماشین", "roadtrip", "love"].includes(word));
  const { features: plot, rest } = likelyMusic ? { features: [], rest: prompt } : extractPlot(prompt);
  const words = rest.split(" ").filter(Boolean);
  const terms: string[] = [], genreGroups: string[][] = [], moodFeatures: string[] = [];
  const excludedGenres = new Set<string>(), excludedMoods = new Set<string>();
  let exclude = false;
  let country = "", language = "", earliest = 0, latest = 0, maxMinutes = 0;
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (!word || formats.has(word)) continue;
    if (word === "exclude" || word === "نه") { exclude = true; continue; }
    if (["latest", "recent", "جدید", "جدیدترین"].includes(word) || word === "new" && formats.has(words[i + 1])) {
      earliest ||= new Date().getUTCFullYear() - 1;
      continue;
    }
    if (/^(19|20)\d\d$/.test(word)) {
      const year = Number(word);
      const prev = words[i - 1] === "از" ? words[i - 2] : words[i - 1];
      if (prev === "after" || prev === "بعد") earliest = year + 1;
      else if (prev === "before" || prev === "قبل") latest = year - 1;
      else if (prev === "since" || words[i - 1] === "از") earliest = year;
      else earliest = latest = year;
      continue;
    }
    if (["under", "زیر"].includes(word) && /^\d{1,3}$/.test(words[i + 1])) {
      maxMinutes = Number(words[++i]);
      if (["hours", "hour", "ساعت"].includes(words[i + 1])) { maxMinutes *= 60; i++; }
      else if (["minutes", "minute", "min", "دقیقه"].includes(words[i + 1])) i++;
      continue;
    }
    if (["after", "since", "before", "بعد", "قبل"].includes(word) || fillers.has(word) ||
        plot.length && storyFillers.has(word)) continue;
    const mood = kind === "all" || kind === "music" ? moods.get(word) : undefined;
    const genre = facetValue("genre", word);
    const group = kind === "music" && mood ? null : genres.get(word) || (genre ? [genre] : null);
    if (mood || group) {
      if (exclude) {
        group?.forEach(item => excludedGenres.add(item));
        if (mood) excludedMoods.add(mood);
        exclude = false;
      } else {
        if (group && !genreGroups.some(items => items[0] === group[0] && items.length === group.length)) genreGroups.push(group);
        if (mood && !moodFeatures.includes(mood)) moodFeatures.push(mood);
      }
      continue;
    }
    // Two-letter region codes also mean ordinary words, e.g. "up" and "it".
    const place = origin.get(word) || (word.length > 3 && facetValue("country", word));
    if (place) { country = place; continue; }
    const lang = word.length > 3 && facetValue("language", word);
    if (lang) { language = lang; continue; }
    const correction = plot.length && correctedPlotWord(word);
    if (correction) {
      if (!plot.includes(correction)) plot.push(correction);
      continue;
    }
    if (word.length > 1 && !terms.includes(word)) terms.push(word);
  }
  // A duration in a cross-catalog prompt normally describes a film, not
  // an individual episode. Explicit series searches keep episode runtimes.
  const video = kind !== "music" && (!moodFeatures.length || !!genreGroups.length || !!plot.length);
  const music = !plot.length && (kind === "all" || kind === "music") && !maxMinutes && (!genreGroups.length || !!moodFeatures.length);
  const valid = !conflict && !exclude && terms.length + plot.length + moodFeatures.length <= 14 &&
    Boolean(terms.length || plot.length || genreGroups.length || moodFeatures.length || country || language || earliest || latest || maxMinutes);
  return { raw, kind: maxMinutes && kind === "all" ? "film" : kind, terms, genreGroups, excludedGenres,
    plot, moodFeatures, excludedMoods, country, language, earliest, latest, maxMinutes, video: valid && video, music: valid && music };
}

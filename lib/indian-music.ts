import { searchText } from "./typo-search";

import covers from "./data/indian-cover-art.json";
import releases from "./data/indian-releases.json";

export const indianMusicUpdatedAt = releases.updatedAt;

export const indianMusicSources = {
  upmusics: {
    name: "UpMusics",
    url: "https://upmusics.com/دانلود-آهنگ-های-هندی/",
  },
  "musics-fa": {
    name: "Musics-Fa",
    url: "https://musics-fa.com/download-song/01105606/",
  },
  sevilmusics: {
    name: "Sevil Musics",
    url: "https://sevilmusics.com/article/ahangehendi/",
  },
  "apple-music": {
    name: "Apple Music",
    url: "https://music.apple.com/in/",
  },
} as const;

export type IndianMusicSource = keyof typeof indianMusicSources;

export type IndianTrack = {
  title: string;
  persianTitle: string;
  artist?: string;
  aliases?: readonly string[];
  sources: readonly IndianMusicSource[];
  catalog?: { id: string; provider: string };
  coverKey?: string;
  appleId?: number;
  artwork?: Artwork;
  publishedAt?: string;
};

const both = ["upmusics", "musics-fa"] as const;
const all = [...both, "sevilmusics"] as const;

export const indianMusic: readonly IndianTrack[] = [
  ...releases.tracks.map(track => ({ ...track, sources: ["apple-music"] as const })),
  // Titles from the three publisher collections, reviewed on 2026-12-25.
  { title: "Tum Hi Ho", persianTitle: "توم هی هو", artist: "Arijit Singh", aliases: ["آرجیت سینگ", "آریجیت سینگ", "तुम ही हो", "अरिजीत सिंह"], sources: both },
  { title: "Jai Ho", persianTitle: "جی هو", artist: "A.R. Rahman", aliases: ["آر رحمان", "जय हो", "Slumdog Millionaire"], sources: [], catalog: { id: "worldofmusic-69835", provider: "World of Music" } },
  { title: "Chaleya", persianTitle: "چالیا", artist: "Arijit Singh", aliases: ["آرجیت سینگ", "آریجیت سینگ", "चलेया", "अरिजीत सिंह", "Jawan"], sources: both },
  { title: "Kala Chashma", persianTitle: "کالا چشما", aliases: ["काला चश्मा", "Baar Baar Dekho"], sources: all },
  { title: "Jalebi Baby", persianTitle: "جلبی بیبی", artist: "Tesher", aliases: ["Jalebi Baby", "जलेबी बेबी"], sources: ["sevilmusics"] },
  { title: "Janam Janam", persianTitle: "جنم جنم", aliases: ["जनम जनम", "Dilwale"], sources: both },
  { title: "Kaavaalaa", persianTitle: "کاوالا", aliases: ["Kaavaala", "Kaavalaa", "Jailer", "जेलर"], sources: both },
  { title: "Ringa Ringa", persianTitle: "رینگا رینگا", artist: "A.R. Rahman", aliases: ["آر رحمان", "Slumdog Millionaire"], sources: [], catalog: { id: "worldofmusic-69828", provider: "World of Music" } },
  { title: "Ramaiya Vastavaiya (Remix)", persianTitle: "رامایا مساویا", aliases: ["रमैया वस्तावैया"], sources: [], catalog: { id: "musicfa-88d3afb4a32b28", provider: "Musics-Fa" } },
  { title: "Tu Meri", persianTitle: "تو مری", aliases: ["तू मेरी", "Bang Bang"], sources: both },
  { title: "Dilbar", persianTitle: "دلبر دلبر", aliases: ["दिलबर"], sources: all },
  { title: "Sawan Aaya Hai", persianTitle: "ساون آیا هه", artist: "Arijit Singh", aliases: ["آرجیت سینگ", "آریجیت سینگ", "सावन आया है", "अरिजीत सिंह"], sources: both },
  { title: "Aaj Ki Raat", persianTitle: "آج کی رات", artist: "Sonu Nigam · Mahalaxmi Iyer · Alisha Chinai", aliases: ["آج کی رات", "आज की रात"], sources: [], catalog: { id: "worldofmusic-69831", provider: "World of Music" } },
  { title: "Kabhi Jo Baadal Barse", persianTitle: "کبی جو بادل", aliases: ["کابھی جو بادل", "कभी जो बादल बरसे"], sources: both },
  { title: "Raabta", persianTitle: "رابتا", aliases: ["Raabta", "राब्ता", "رابطه"], sources: both },
  { title: "Mere Nishaan", persianTitle: "مره نیشان", aliases: ["मेरे निशान", "Darshan Raval", "دارشان", "Mere Nishaan"], sources: all },
  { title: "Hamdard", persianTitle: "همدرد", artist: "Arijit Singh", aliases: ["Humdard", "آرجیت سینگ", "آریجیت سینگ", "हमदर्द", "अरिजीत सिंह"], sources: both },
  { title: "Main Yahaan Hoon", persianTitle: "مین یاهان هو", aliases: ["Main Yahan Hoon", "मैं यहाँ हूँ", "Veer Zaara"], sources: both },
  { title: "Mercy", persianTitle: "مرسی", artist: "Badshah", aliases: ["بادشاه"], sources: all },
  { title: "Saturday Saturday", persianTitle: "ستردی ستردی", aliases: ["Saturday Saturday"], sources: all },
  { title: "Naah", persianTitle: "ناح کوریه", aliases: ["Naah Goriye", "नाह"], sources: all },
  { title: "Thodi Jagah", persianTitle: "تودی جاگا", artist: "Arijit Singh", aliases: ["Todi Jagah", "آرجیت سینگ", "آریجیت سینگ", "अरिजीत सिंह", "थोड़ी जगह"], sources: both },
  { title: "Ranjha", persianTitle: "رنجها", aliases: ["Ranjha", "रांझा", "Shershaah"], sources: both },
  { title: "Bom Diggy", persianTitle: "بوم دیگی دیگی بام بام", aliases: ["Bom Diggy Diggy"], sources: all },
  { title: "Mundian", persianTitle: "موندیان", aliases: ["Mundian", "Mundian To Bach Ke"], sources: all },
  { title: "Ishqam", persianTitle: "عشقم دلبر دیدی نه", aliases: ["Mika Singh", "Ali Quli Mirza", "میکا سینگ"], sources: all },
  { title: "Mashallah", persianTitle: "ماشالا ماشالا", aliases: ["Mashallah", "Ek Tha Tiger", "माशाअल्लाह"], sources: both },
  { title: "Manike Mage Hithe", persianTitle: "مانیکه ماگه هیته", artist: "Yohani", aliases: ["Manike", "یوهانی"], sources: both },
  { title: "Desi Girl", persianTitle: "دسی گرل", aliases: ["देसी गर्ल"], sources: ["sevilmusics"] },
  { title: "Cutiepie", persianTitle: "کیوتی پای", aliases: ["Cutie Pie"], sources: ["sevilmusics"] },
  { title: "Baaki Baatein Peene Baad", persianTitle: "باقی باتین پینے بعد", sources: ["sevilmusics"] },
  { title: "Thug Ranjha", persianTitle: "تاگ رنجها", sources: ["sevilmusics"] },
  { title: "Beat Juunglee", persianTitle: "بیت جنگلی", sources: ["sevilmusics"] },
  { title: "Lado Rani", persianTitle: "لادو رانی", sources: all },
  { title: "O... Saya", persianTitle: "او سایا", artist:"A.R. Rahman", aliases:["Slumdog Millionaire","ओ साया"], sources:[],catalog:{id:"worldofmusic-69823",provider:"World of Music"},coverKey:"Jai Ho" },
  { title: "Mausam & Escape", persianTitle: "موسم و فرار", artist:"A.R. Rahman", aliases:["Slumdog Millionaire"], sources:[],catalog:{id:"worldofmusic-69825",provider:"World of Music"},coverKey:"Jai Ho" },
  { title: "Liquid Dance", persianTitle: "لیکوئید دنس", artist:"A.R. Rahman", aliases:["Slumdog Millionaire"], sources:[],catalog:{id:"worldofmusic-69829",provider:"World of Music"},coverKey:"Jai Ho" },
  { title: "Millionaire", persianTitle: "میلیونر", artist:"A.R. Rahman", aliases:["Slumdog Millionaire","Madhumitha"], sources:[],catalog:{id:"worldofmusic-69832",provider:"World of Music"},coverKey:"Jai Ho" },
  { title: "Gangsta Blues", persianTitle: "گانگستا بلوز", artist:"A.R. Rahman", aliases:["Slumdog Millionaire","BlaaZe"], sources:[],catalog:{id:"worldofmusic-69833",provider:"World of Music"},coverKey:"Jai Ho" },
  { title: "Dreams on Fire", persianTitle: "دریمز آن فایر", artist:"A.R. Rahman", aliases:["Slumdog Millionaire","Suzanne"], sources:[],catalog:{id:"worldofmusic-69834",provider:"World of Music"},coverKey:"Jai Ho" },
  { title: "Riots", persianTitle: "شورش‌ها", artist:"A.R. Rahman", aliases:["Slumdog Millionaire"], sources:[],catalog:{id:"worldofmusic-69824",provider:"World of Music"},coverKey:"Jai Ho" },
];

const countryQueries = new Set([
  "indian", "india", "indian music", "indian songs", "bollywood", "bollywood music",
  "بولیوود", "بالیوود", "هندی", "هند", "آهنگ هندی", "آهنگ های هندی", "آهنگهای هندی", "موسیقی هند",
  "موزیک هندی", "موسیقی هندی", "भारतीय संगीत", "हिंदी गाने", "बॉलीवुड",
].map(value => searchText(value)));

export function isIndianMusicSource(value: string): value is IndianMusicSource {
  return Object.hasOwn(indianMusicSources, value);
}

export function searchIndianMusic(query = "", source?: IndianMusicSource) {
  const normalized = searchText(query, 160);
  const candidates = source ? indianMusic.filter(track =>
    track.sources.includes(source) || track.catalog?.provider === indianMusicSources[source].name
  ) : indianMusic;
  if (!query.trim() || countryQueries.has(normalized)) return candidates;
  if (normalized.length < 2) return [];
  const terms = normalized.split(" ");
  return candidates.filter(track => {
    const text = searchText([
      track.title, track.persianTitle, track.artist, indianArtwork(track)?.artist, indianArtwork(track)?.album, ...(track.aliases ?? []),
      ...track.sources.map(id => indianMusicSources[id].name), track.catalog?.provider,
    ].filter(Boolean).join(" "), 2000);
    return terms.every(term => text.includes(term));
  });
}

export function indianMusicHref(track: IndianTrack) {
  return track.catalog ? `/music/${track.catalog.id}?play=1`
    : `/music/${indianTrackId(track)}`;
}

export function indianTrackId(track: IndianTrack) {
  if (track.appleId) return "indian-apple-" + track.appleId;
  return track.catalog?.id ?? "indian-" + track.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

type Artwork = { path: string; sourceUrl: string; credit: string; album: string; artist: string; artUrl: string; width: number; height: number };
export function indianArtwork(track: IndianTrack) {
  return track.artwork ?? (covers as Record<string, Artwork>)[track.coverKey ?? track.title];
}

export function indianSourceHref(track: IndianTrack, source: IndianMusicSource) {
  if (source === "apple-music") return track.artwork?.sourceUrl ?? indianMusicSources[source].url;
  // A text fragment helps locate the song on the publisher's collection page.
  // Some pages display English titles too.
  const label = source === "sevilmusics" && ["Jalebi Baby", "Desi Girl", "Cutiepie", "Baaki Baatein Peene Baad", "Thug Ranjha", "Beat Juunglee", "Saturday Saturday", "Bom Diggy", "Lado Rani", "Mercy", "Mundian", "Mere Nishaan"].includes(track.title)
    ? track.title : track.persianTitle;
  return indianMusicSources[source].url + "#:~:text=" + encodeURIComponent(label);
}

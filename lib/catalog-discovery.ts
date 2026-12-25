import path from "node:path";
import { setImmediate } from "node:timers/promises";
import { facetLabel } from "./catalog-facets.mjs";
import { contentRestriction } from "./content-restrictions.mjs";
import { loadCreatorProfiles } from "./creator-profile-store";
import type { DiscoverKind } from "./discover-links";
import { discoverIntent } from "./discovery-intent";
import { readFileSnapshot, type FileSnapshot } from "./file-snapshot";
import type { Locale } from "./i18n";
import { sizedImageUrl } from "./image-url";
import type { MoodPlaylist } from "./mood-playlists";
import { singerIdentityTerms, type SingerIdentity } from "./music-artist-identity";
import type { MusicTrack } from "./music-types";
import { isAwaitingTitleLinks } from "./title-availability";
import { localizedTitle } from "./title-display";
import type { VodCard } from "./types";
import { searchText } from "./typo-search";
import { loadVodSearchIndex } from "./vod-index";
import { loadSearchMetadata, type SearchMetadata } from "./vod-search-metadata";

type Intent = ReturnType<typeof discoverIntent>;
type Entry = {
  id: string;
  kind: Exclude<DiscoverKind, "all">;
  year: number | null;
  video?: VodCard;
  track?: MusicTrack;
  tags?: Set<string>;
  artists?: string[];
  names: string;
  text: string;
};
type Playlist = Pick<MoodPlaylist, "trackIds" | "scope" | "mood" | "title">;
type Library = { tracks: MusicTrack[]; playlists: Playlist[]; singers?: SingerIdentity[] };
const tracksCache: FileSnapshot<Pick<Library, "tracks">> = {};
const listsCache: FileSnapshot<Pick<Library, "playlists">> = {};
const data = path.join(process.cwd(), "public", "data");

type Hit = { row: Entry; named: boolean; score: number; weights: number[] };
// The common Latin/Persian case avoids a Unicode property lookup on every
// character in the catalog. Other scripts use the shared search normalizer.
function padded(text: string) {
  if (/[^\u0000-\u007f\u0600-\u06ff\u2000-\u206f]/.test(text)) return " " + searchText(text, 1200) + " ";
  return " " + text.toLowerCase().replace(/[آأإ]/g, "ا").replace(/[يى]/g, "ی").replace(/ك/g, "ک")
    .replace(/[\u064b-\u065f'’]/g, "").replace(/[^a-z0-9\u0620-\u064a\u067e-\u06cc]+/g, " ") + " ";
}

// A single reader per immutable snapshot. Keep this out of the regular search
// path and yield during normalization so other requests can still use Node.
const videoRows = new WeakMap<VodCard[], { metadata: SearchMetadata; rows: Promise<Entry[]> }>();
export async function videoEntries(items: VodCard[], metadata: SearchMetadata = {}) {
  const cached = videoRows.get(items);
  if (cached?.metadata === metadata) return cached.rows;
  const rows = (async () => {
    const result: Entry[] = [];
    for (const card of items) {
      const id = card.imdbCode || card.id;
      if (!id || isAwaitingTitleLinks(card)) continue;
      const meta = metadata[id];
      const localized = card.persianOverview?.startsWith("دانلود فیلم بدون سانسور") ? "" : card.persianOverview;
      result.push({
        id, kind: /series|episode|show/i.test(card.type) ? "series" : "film", year: card.year, video: card,
        names: padded([card.title, card.persianTitle, id, ...meta?.aliases ?? [], ...meta?.people ?? []].join(" ")),
        text: padded([card.overview, localized].join(" ")),
      });
      if (result.length % 384 === 0) await setImmediate();
    }
    return result;
  })();
  videoRows.set(items, { metadata, rows });
  return rows;
}

const musicRows = new WeakMap<MusicTrack[], { playlists: Playlist[]; singers?: SingerIdentity[]; rows: Entry[] }>();
export function musicEntries({ tracks, playlists, singers }: Library) {
  const cached = musicRows.get(tracks);
  if (cached?.playlists === playlists && cached.singers === singers) return cached.rows;
  const aliases = new Map<string, string[]>();
  for (const profile of singers ?? []) {
    const names = singerIdentityTerms(profile);
    for (const slug of profile.artistSlugs) aliases.set(slug, names);
  }
  const membership = new Map<string, Set<string>>();
  for (const list of playlists) {
    for (const id of list.trackIds) {
      const tags = membership.get(id) ?? new Set<string>();
      tags.add(list.mood);
      if (list.scope === "persian" || list.mood.startsWith("persian-")) tags.add("persian");
      membership.set(id, tags);
    }
  }
  const rows: Entry[] = [];
  for (const track of tracks) {
    if (!track.sources.some(source => source.playback !== false && source.available !== false)) continue;
    const credits = track.artists.flatMap(artist =>
      [artist.name, artist.slug, ...artist.aliases ?? [], ...aliases.get(artist.slug) ?? []]);
    rows.push({
      id: track.id, kind: "music", track, tags: membership.get(track.id), artists: credits.map(name => searchText(name)),
      year: Number(track.publishedAt?.match(/^(?:19|20)\d\d/)?.[0]) || null,
      names: padded([track.title, track.persianTitle, ...credits].join(" ")),
      text: padded([track.album?.title, track.category, ...track.moods ?? []].join(" ")),
    });
  }
  musicRows.set(tracks, { playlists, singers, rows });
  return rows;
}

async function loadMusicRows() {
  // Use the curated tracks snapshot (~4 MB) instead of the full music archive.
  const [{ tracks }, { playlists }, { singers }] = await Promise.all([
    readFileSnapshot(path.join(data, "music-mood-tracks.json"), tracksCache),
    readFileSnapshot(path.join(data, "music-mood-playlists.json"), listsCache),
    loadCreatorProfiles(),
  ]);
  return musicEntries({ tracks, playlists, singers });
}

const timeTravel = / time travel| travel(?:s|led|ing)? (?:back |through |in )+time | time machine | سفر (?:در زمان|به گذشته|به اینده) /;
// Match frequent plot concepts in either language, including when only the
// English synopsis survived a provider import. No title-specific mappings.
const clue = new Map<string, RegExp>([["timetravel", timeTravel]]);
for (const family of [
  "dream dreams خواب رویا", "thief thieves دزد سارق", "steal steals stealing میدزده دزدی",
  "hacker hackers هکر", "simulation simulated شبیهسازی", "prison jail زندان", "banker بانکدار",
  "astronaut astronauts فضانورد", "robot robots ربات", "space فضا فضایی", "shark sharks کوسه",
  "magic magical wizard wizards wizardry جادو جادوگر جادوگری", "school مدرسه", "boy پسر پسربچه",
]) {
  const words = searchText(family).split(" ");
  const pattern = new RegExp(" (?:" + words.join("|") + ") ");
  for (const word of words) clue.set(word, pattern);
}
const moodLabels: Record<string, [string, string]> = {
  road: ["جاده", "Road trip"], calm: ["آرام", "Calm"], focus: ["تمرکز", "Focus"],
  workout: ["ورزش", "Workout"], party: ["مهمانی", "Party"], sad: ["غمگین", "Sad"],
  sleep: ["خواب", "Sleep"], romance: ["عاشقانه", "Romance"], nostalgia: ["نوستالژی", "Nostalgia"],
  rain: ["باران", "Rain"], instrumental: ["بی‌کلام", "Instrumental"], classical: ["کلاسیک", "Classical"],
  jazz: ["جاز", "Jazz"], rock: ["راک", "Rock"], "persian-remix": ["ریمیکس", "Remix"],
  "persian-pop": ["پاپ", "Pop"], cinema: ["سینما", "Cinema"],
};

function fits(row: Entry, intent: Intent) {
  const { kind, country, language, maxMinutes, earliest, latest } = intent;
  if (kind !== "all" && row.kind !== kind) return false;
  if (earliest && (!row.year || row.year < earliest)) return false;
  if (latest && (!row.year || row.year > latest)) return false;
  if (row.video) {
    const { genres, countries, languages, runtimeMinutes } = row.video;
    if (maxMinutes && (!runtimeMinutes || runtimeMinutes >= maxMinutes)) return false;
    if (country && !countries.includes(country)) return false;
    if (language && !languages.includes(language)) return false;
    return intent.genreGroups.every(group => group.some(genre => genres.includes(genre)));
  }
  if (country && (country !== "Iran" || !row.tags?.has("persian"))) return false;
  if (language && (language !== "Persian" || !row.tags?.has("persian"))) return false;
  return intent.moodGroups.every(group => group.some(mood => row.tags?.has(mood)));
}

function reasonFor(row: Entry, intent: Intent, locale: Locale, named: boolean) {
  const fa = locale === "fa";
  const evidence: string[] = [];
  if (row.video) {
    if (intent.country) evidence.push(facetLabel("country", intent.country, locale));
    if (intent.language) evidence.push(facetLabel("language", intent.language, locale));
    for (const group of intent.genreGroups) {
      const genre = group.find(g => row.video?.genres.includes(g));
      if (genre) evidence.push(facetLabel("genre", genre, locale));
    }
    if (intent.maxMinutes) evidence.push(row.video.runtimeMinutes + (fa ? " دقیقه" : " min"));
    if (intent.terms.includes("timetravel")) evidence.push(fa ? "سفر در زمان" : "Time travel");
  } else if (intent.moodGroups.length) {
    const names = intent.moodGroups.map(group => moodLabels[group[0]][fa ? 0 : 1]);
    evidence.push((fa ? "در گلچین " : "In the collection · ") + names.join(" / "));
  } else if (intent.country || intent.language) {
    evidence.push(fa ? "گلچین ایرانی" : "Persian collection");
  }
  if (intent.terms.length && !evidence.length) {
    if (row.video) return named ? (fa ? "تطابق نام یا عوامل" : "Title or credits match")
      : (fa ? "تطابق با خلاصهٔ داستان" : "Story matches your description");
    return named ? (fa ? "تطابق آهنگ یا خواننده" : "Track or artist match") : (fa ? "تطابق آلبوم یا سبک" : "Album or style match");
  }
  return [...new Set(evidence)].join(" · ") || (fa ? "انتشار در " : "Released in ") + row.year;
}

function present({ row, named }: Hit, intent: Intent, locale: Locale) {
  const reason = reasonFor(row, intent, locale, named);
  const common = { kind: row.kind, reason };
  if (row.video) {
    const card = row.video;
    const title = localizedTitle(card, locale);
    return { ...common, title: /^دانلود\s/.test(title) ? card.title : title, href: "/" + encodeURIComponent(row.id),
      image: sizedImageUrl(card.posterUrl || card.backdropUrl, 185),
      subtitle: [card.year, card.imdbRating && "IMDb " + card.imdbRating].filter(Boolean).join(" · ") };
  }
  const track = row.track!;
  return { ...common, title: locale === "fa" && track.persianTitle || track.title,
    href: "/music/" + encodeURIComponent(row.id), image: sizedImageUrl(track.coverUrl, 185),
    subtitle: track.artists.map(artist => artist.name).join(" · ") };
}

export function rankDiscoveries(rows: Entry[], intent: Intent, locale: Locale) {
  const terms = intent.terms.map(word => " " + word + " ");
  const titlePhrase = intent.terms.join(" ") || intent.raw;
  const phrase = " " + titlePhrase + " ";
  const patterns = intent.terms.map(term => clue.get(term));
  const frequency = terms.map(() => 0);
  const hits: Hit[] = [];
  let population = 0;
  for (const row of rows) {
    if (row.video ? !intent.video : !intent.music) continue;
    if (!fits(row, intent)) continue;
    population++;
    let named = true;
    const weights: number[] = [];
    for (let i = 0; i < terms.length; i++) {
      const term = terms[i];
      // Titles, aliases and credits are higher-confidence fields than descriptions.
      let tf = row.names.includes(term) ? 5 : 0;
      if (!tf) {
        named = false;
        const pattern = patterns[i];
        if (pattern) tf = pattern.test(row.text) ? 1 : 0;
        else {
          const first = row.text.indexOf(term);
          if (first !== -1) tf = row.text.includes(term, first + 1) ? 2 : 1;
        }
      }
      if (tf) frequency[i]++;
      weights.push(tf);
    }
    // A high rating or matching format never compensates for missing clues.
    if (weights.includes(0)) continue;
    const item = row.video || row.track!;
    const titleHit = row.names.includes(phrase);
    const exact = titleHit && [item.title, item.persianTitle].some(name => name && searchText(name) === titlePhrase);
    const score = (exact ? 28 : row.artists?.includes(titlePhrase) ? 21 : titleHit ? 9 : 0) +
      (row.video ? (row.video.imdbRating ?? 0) / 3 + Math.log10(1 + (row.video.imdbVotes ?? 0)) / 2 : 0);
    hits.push({ row, score, weights, named });
  }
  // Saturated term frequencies and inverse document frequencies in the
  // filtered corpus let uncommon clues outweigh frequent incidental words.
  const idf = frequency.map(df => Math.log1p((population - df + 0.5) / (df + 0.5)));
  for (const hit of hits) {
    hit.weights.forEach((tf, i) => { hit.score += idf[i] * (2.2 * tf) / (1.2 + tf); });
  }
  hits.sort((a, b) => b.score - a.score);
  const results = [];
  const seen = new Set<string>();
  for (const hit of hits) {
    if (hit.row.video && contentRestriction(hit.row.video)) continue;
    if (seen.has(hit.row.id)) continue;
    seen.add(hit.row.id);
    results.push(present(hit, intent, locale));
    if (results.length === 6) break;
  }
  return results;
}

export async function discover(query: string, kind: DiscoverKind, locale: Locale) {
  const intent = discoverIntent(query, kind);
  const [video, music] = await Promise.all([
    intent.video ? loadVodSearchIndex().then(async index => videoEntries(index.items, await loadSearchMetadata())) : [],
    intent.music ? loadMusicRows().catch(error => { if (!intent.video) throw error; return []; }) : [],
  ]);
  return rankDiscoveries(video.length && music.length ? [...video, ...music] : video.length ? video : music, intent, locale);
}

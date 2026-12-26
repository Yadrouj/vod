import path from "node:path";
import { setImmediate } from "node:timers/promises";
import { facetLabel } from "./catalog-facets.mjs";
import { contentRestriction } from "./content-restrictions.mjs";
import { loadCreatorProfiles } from "./creator-profile-store";
import type { DiscoverKind } from "./discover-links";
import { discoverIntent, moodLabels, musicFeatures } from "./discovery-intent";
import { DiscoveryVectors, extractPlot, plotLabels } from "./discovery-vectors";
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
import { winterCollections, winterTracks } from "./winter-music";
import { searchSemantic } from "./semantic-search";
import plotClues from "./data/discovery-plot-clues.json";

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
type Singer = SingerIdentity & { imageUrl?: string | null; archiveTrackCount?: number };
type Selection = { tracks: MusicTrack[]; playlists: Playlist[] };
type Library = Selection & { singers?: Singer[]; editorial?: Selection };
const winter: Selection = { tracks: winterTracks, playlists: winterCollections };
const tracksCache: FileSnapshot<Pick<Library, "tracks">> = {};
const listsCache: FileSnapshot<Pick<Library, "playlists">> = {};
const data = path.resolve(process.env.VOD_DATA_DIR || "public/data");

type Hit = { row: Entry; named: boolean; score: number; weights: number[]; evidence: string[] };
const spaces = new WeakMap<Entry[], DiscoveryVectors>();
// The common Latin/Persian case avoids a Unicode property lookup on every
// character in the catalog. Other scripts use the shared search normalizer.
function padded(text: string) {
  if (/[^\u0000-\u007f\u0600-\u06ff\u2000-\u206f]/.test(text)) return " " + searchText(text, 1200) + " ";
  return " " + text.toLowerCase().replace(/[آأإ]/g, "ا").replace(/[يى]/g, "ی").replace(/ك/g, "ک")
    .replace(/[\u064b-\u065f'’]/g, "").replace(/[^a-z0-9\u0620-\u064a\u067e-\u06cc]+/g, " ").trim() + " ";
}

// A single reader per immutable snapshot. Keep this out of the regular search
// path and yield during normalization so other requests can still use Node.
const videoRows = new WeakMap<VodCard[], { metadata: SearchMetadata; rows: Promise<Entry[]> }>();
const emptyMetadata: SearchMetadata = {};
export async function videoEntries(items: VodCard[], metadata: SearchMetadata = emptyMetadata) {
  const cached = videoRows.get(items);
  if (cached?.metadata === metadata) return cached.rows;
  const rows = (async () => {
    const result: Entry[] = [];
    const vectors = new DiscoveryVectors();
    for (const card of items) {
      const id = card.imdbCode || card.id;
      if (!id || isAwaitingTitleLinks(card)) continue;
      const meta = metadata[id];
      const localized = card.persianOverview?.startsWith("دانلود فیلم بدون سانسور") ? "" : card.persianOverview;
      const description = padded([(plotClues as Record<string,string>)[id],card.overview && card.overview === localized ? card.overview : [card.overview, localized].join(" ")].filter(Boolean).join(" "));
      const title = padded([card.title, card.persianTitle].join(" "));
      vectors.add(result.length, extractPlot(title + description).features);
      result.push({
        id, kind: /series|episode|show/i.test(card.type) ? "series" : "film", year: card.year, video: card,
        names: title + padded([id, ...meta?.aliases ?? [], ...meta?.people ?? []].join(" ")),
        text: description,
      });
      if (result.length % 192 === 0) await setImmediate();
    }
    vectors.finish(result.length);
    spaces.set(result, vectors);
    return result;
  })();
  videoRows.set(items, { metadata, rows });
  rows.catch(() => { if (videoRows.get(items)?.rows === rows) videoRows.delete(items); });
  return rows;
}

const musicRows = new WeakMap<MusicTrack[], Omit<Library, "tracks"> & { rows: Entry[] }>();
const artistProfiles = new WeakMap<Entry[], Map<string, Singer | null>>();
export function musicEntries({ tracks, playlists, singers, editorial }: Library) {
  const cached = musicRows.get(tracks);
  if (cached?.playlists === playlists && cached.singers === singers && cached.editorial === editorial) return cached.rows;
  const aliases = new Map<string, string[]>();
  const profiles = new Map<string, Singer | null>();
  for (const profile of singers ?? []) {
    const names = singerIdentityTerms(profile);
    // These transliterations also resolve to the verified profile in the
    // full suggestions index. No fuzzy joins across similarly named artists.
    if (profile.slug === "moein" && profile.nameFa === "معین") names.push("Moien", "Moeen");
    for (const slug of profile.artistSlugs) aliases.set(slug, names);
    if (!profile.archiveTrackCount || !profile.artistSlugs.length) continue;
    for (const value of names) {
      const key = searchText(value);
      if (key) profiles.set(key, profiles.has(key) && profiles.get(key) !== profile ? null : profile);
    }
  }
  const membership = new Map<string, Set<string>>();
  for (const list of [...playlists, ...editorial?.playlists ?? []]) {
    for (const id of list.trackIds) {
      const tags = membership.get(id) ?? new Set<string>();
      tags.add(list.mood);
      if (list.scope === "persian" || list.scope === "ایرانی" || list.mood.startsWith("persian-")) tags.add("persian");
      membership.set(id, tags);
    }
  }
  const rows: Entry[] = [];
  const vectors = new DiscoveryVectors();
  const catalog = editorial ? new Map([...tracks, ...editorial.tracks].map(track => [track.id, track])).values() : tracks;
  for (const track of catalog) {
    if (!track.sources.some(source => source.playback !== false && source.available !== false)) continue;
    const credits = track.artists.flatMap(artist =>
      [artist.name, artist.slug, ...artist.aliases ?? [], ...aliases.get(artist.slug) ?? []]);
    const membershipTags = membership.get(track.id);
    const features = musicFeatures([...membershipTags ?? [], ...track.moods ?? []]);
    vectors.add(rows.length, features);
    if (membershipTags?.has("persian")) features.add("persian");
    rows.push({
      id: track.id, kind: "music", track, tags: features, artists: credits.map(name => searchText(name)),
      year: Number(track.publishedAt?.match(/^(?:19|20)\d\d/)?.[0]) || null,
      names: padded([track.title, track.persianTitle, ...credits].join(" ")),
      text: padded([track.album?.title, track.category, ...track.moods ?? []].join(" ")),
    });
  }
  vectors.finish(rows.length);
  spaces.set(rows, vectors);
  artistProfiles.set(rows, profiles);
  musicRows.set(tracks, { playlists, singers, editorial, rows });
  return rows;
}

async function loadMusicRows() {
  // Use the curated tracks snapshot (~4 MB) instead of the full music archive.
  const [{ tracks }, { playlists }, { singers }] = await Promise.all([
    readFileSnapshot(path.join(data, "music-mood-tracks.json"), tracksCache),
    readFileSnapshot(path.join(data, "music-mood-playlists.json"), listsCache),
    loadCreatorProfiles(),
  ]);
  return musicEntries({ tracks, playlists, singers, editorial: winter });
}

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
    if (intent.excludedGenres.size && genres.some(genre => intent.excludedGenres.has(genre))) return false;
    return intent.genreGroups.every(group => group.some(genre => genres.includes(genre)));
  }
  if (country && (country !== "Iran" || !row.tags?.has("persian"))) return false;
  if (language && (language !== "Persian" || !row.tags?.has("persian"))) return false;
  for (const tag of intent.excludedMoods) if (row.tags?.has(tag)) return false;
  return true;
}

function reasonFor({ row, named, evidence: matched }: Hit, intent: Intent, locale: Locale) {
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
    for (const name of matched) evidence.push(fa ? plotLabels.get(name) ?? name : name);
  } else if (matched.length) {
    for (const name of matched) evidence.push(fa ? moodLabels.get(name) ?? name : name);
  } else if (intent.country || intent.language) {
    evidence.push(fa ? "گلچین ایرانی" : "Persian collection");
  }
  if (intent.terms.length && !evidence.length) {
    if (row.video) return named ? (fa ? "تطابق نام یا عوامل" : "Title or credits match")
      : (fa ? "تطابق با خلاصهٔ داستان" : "Story matches your description");
    return named ? (fa ? "تطابق آهنگ یا خواننده" : "Track or artist match") : (fa ? "تطابق آلبوم یا سبک" : "Album or style match");
  }
  return [...new Set(evidence)].slice(0, 5).join(" · ") || (fa ? "انتشار در " : "Released in ") + row.year;
}

function present(hit: Hit, intent: Intent, locale: Locale) {
  const { row } = hit;
  const reason = reasonFor(hit, intent, locale);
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

export function rankDiscoveries(rows: Entry[], intent: Intent, locale: Locale, additional?: Entry[]) {
  const terms = intent.terms.map(word => " " + word + " ");
  const titlePhrase = intent.plot.length ? intent.raw : intent.terms.join(" ") || intent.raw;
  const phrase = " " + titlePhrase + " ";
  const frequency = terms.map(() => 0);
  const hits: Hit[] = [];
  const results: ReturnType<typeof present>[] = [];
  let population = 0;
  for (const library of [rows, additional]) {
    if (!library?.length) continue;
    const music = library[0].kind === "music";
    if (music ? !intent.music : !intent.video) continue;
    const features = music ? intent.moodFeatures : intent.plot;
    const candidates = features.length ? spaces.get(library)?.nearest(features) : null;
    const profile = music && !features.length && !intent.earliest && !intent.latest && !intent.country &&
      !intent.language && !intent.excludedMoods.size && artistProfiles.get(library)?.get(titlePhrase);
    if (profile) {
      const fa = locale === "fa";
      results.push({
        kind: "music", href: "/music/artists/" + encodeURIComponent(profile.slug),
        title: fa ? profile.nameFa || profile.name : profile.name, image: sizedImageUrl(profile.imageUrl, 185),
        subtitle: fa ? "خواننده" : "Artist", reason: fa ? "همهٔ آهنگ‌های این خواننده" : "Explore this artist’s music",
      });
    }
    // Preserve single clues, pairs and requested musical styles. For longer
    // descriptions one extra detail may be missing from a short synopsis.
    const minimum = features.length <= 2 ? features.length : features.length - 1;
    const start = hits.length;
    let complete = false;
    for (const position of candidates?.keys() ?? library.keys()) {
      const row = library[position];
      const match = candidates?.get(position);
      const evidence = match?.evidence ?? [];
      if (evidence.length < minimum || !fits(row, intent)) continue;
      if (music && features.some(tag => !evidence.includes(tag) && tag !== "Calm")) continue;
      if (profile && !row.track?.artists.some(artist => profile.artistSlugs.includes(artist.slug))) continue;
      population++;
      let named = true;
      const weights: number[] = [];
      for (let i = 0; i < terms.length; i++) {
        const term = terms[i];
        // Literal clues still constrain retrieval. Never silently drop an
        // unknown name just because a mood or a popular genre matched.
        let tf = row.names.includes(term) ? 5 : 0;
        if (!tf) {
          named = false;
          const first = row.text.indexOf(term);
          if (first !== -1) tf = row.text.includes(term, first + 1) ? 2 : 1;
        }
        if (tf) frequency[i]++;
        weights.push(tf);
      }
      if (weights.includes(0)) continue;
      const item = row.video || row.track!;
      const titleHit = row.names.includes(phrase);
      const exact = titleHit && [item.title, item.persianTitle].some(name => name && searchText(name) === titlePhrase);
      const semantic = match ? 4 * match.cosine : 0;
      const score = (exact ? 28 : row.artists?.includes(titlePhrase) ? 21 : titleHit ? 9 : 0) + semantic +
        (row.video ? (row.video.imdbRating ?? 0) / 2 + Math.log10(1 + (row.video.imdbVotes ?? 0)) : 0);
      // Do not pad the list with incidental overlaps if a full match exists.
      if (!complete && evidence.length === features.length) { complete = true; hits.length = start; }
      if (complete && evidence.length < features.length) continue;
      hits.push({ row, score, weights, named, evidence });
    }
  }
  // Saturated term frequencies and inverse document frequencies in the
  // filtered corpus let uncommon clues outweigh frequent incidental words.
  const idf = frequency.map(df => Math.log1p((population - df + 0.5) / (df + 0.5)));
  for (const hit of hits) {
    hit.weights.forEach((tf, i) => { hit.score += idf[i] * (2.2 * tf) / (1.2 + tf); });
  }
  hits.sort((a, b) => b.score - a.score);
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

async function loadVideoRows() {
  const index = await loadVodSearchIndex();
  return videoEntries(index.items, await loadSearchMetadata());
}

const semanticRows = new WeakMap<Entry[], Map<string, Entry>>();
function semanticLookup(rows: Entry[]) {
  let lookup = semanticRows.get(rows);
  if (!lookup) {
    lookup = new Map(rows.map(row => [row.id, row]));
    semanticRows.set(rows, lookup);
  }
  return lookup;
}

async function discoverCatalog(query: string, kind: DiscoverKind, locale: Locale, originalQuery = query, allowModel = true) {
  const intent = discoverIntent(query, kind);
  const words = searchText(originalQuery).split(" ").filter(Boolean);
  const modelEligible = allowModel && kind !== "music" && intent.kind !== "music" &&
    (intent.video || !intent.music && words.length >= 4);
  const [video, music] = await Promise.all([
    intent.video || modelEligible ? loadVideoRows() : [],
    intent.music ? loadMusicRows().catch(error => { if (!intent.video) throw error; return []; }) : [],
  ]);
  const literal = rankDiscoveries(video, intent, locale, music);
  // Titles and short cast-name searches keep their exact matches immediately.
  const description = words.length >= 4 || intent.plot.length > 0;
  if (!modelEligible || !description && (literal.length > 0 || words.length < 2)) return literal;
  const hits = await searchSemantic(originalQuery);
  if (!hits.length) return literal;
  const lookup = semanticLookup(video);
  const eligible = hits.flatMap(hit => {
    const row = lookup.get(hit.id);
    return row?.video && !contentRestriction(row.video) && fits(row, intent) ? [{row, score:hit.score}] : [];
  });
  const best = eligible[0]?.score ?? 0;
  const byHit = new Map(eligible.map(hit=>[hit.row.id,hit]));
  const sparse = intent.plot.length ? spaces.get(video)?.nearest(intent.plot) : null;
  // Metadata constraints and established plot concepts supplement cross-language
  // embedding retrieval, especially when a publisher provides a short synopsis.
  for(const [position,match] of sparse??[]){
    const row=video[position];
    if(match.evidence.length===intent.plot.length&&!byHit.has(row.id)&&row.video&&!contentRestriction(row.video)&&fits(row,intent)){
      byHit.set(row.id,{row,score:Math.max(.69,best-.058)});
    }
  }
  // E5 embeddings are normalized. Use a minimum similarity and limit the
  // distance from the best match to avoid padding weak, unrelated guesses.
  const clueWords=intent.terms.filter(term=>term.length>=3&&!/^(?:a|the|and|man|woman|team|directed|find|movie|film|about|شود|مردی|زنی|داستان)$/.test(term));
  const confidence = (hit: typeof eligible[number]) => {
    const features=extractPlot(hit.row.names+hit.row.text).features;
    const overlap=intent.plot.length?intent.plot.filter(feature=>features.includes(feature)).length/intent.plot.length:0;
    const names=clueWords.filter(word=>hit.row.names.includes(" "+word+" ")).length;
    const text=clueWords.filter(word=>hit.row.text.includes(" "+word+" ")).length;
    return hit.score+.012*Math.log10(1+(hit.row.video?.imdbVotes??0))+.065*overlap+.025*Math.min(3,names)+.025*Math.min(4,text);
  };
  const semantic = [...byHit.values()].filter(hit => hit.score >= Math.max(.69, best - .065))
    .sort((a,b)=>confidence(b)-confidence(a)).slice(0, 6).map(hit => ({
    ...present({row:hit.row, named:false, score:hit.score, weights:[], evidence:[]}, intent, locale),
    reason: locale === "fa" ? "شباهت معنایی داستان یا عوامل" : locale === "hi" ? "कहानी या कलाकारों से मिलता-जुलता" : "Semantic match to story or credits",
  }));
  if (!semantic.length) return literal;
  const exact = literal.filter(item => {
    const row = lookup.get(decodeURIComponent(item.href.slice(1)));
    return row?.video && [row.video.title, row.video.persianTitle].some(title => title && searchText(title) === searchText(originalQuery));
  });
  const combined=[...exact,...literal.slice(0,3),...semantic,...literal.slice(3)];
  return combined.filter((item,index)=>combined.findIndex(other=>other.href===item.href)===index).slice(0,6);
}

// The custom server and Next's route bundle have separate module caches.
// Share a loader (including refresh checks), never a stale copy of its data.
const runtime = globalThis as typeof globalThis & { sarvnemaDiscovery?: typeof discoverCatalog };
export async function warmDiscovery() {
  runtime.sarvnemaDiscovery = discoverCatalog;
  await loadVideoRows();
}

export function discover(query: string, kind: DiscoverKind, locale: Locale, originalQuery = query, allowModel = true) {
  return (runtime.sarvnemaDiscovery ?? discoverCatalog)(query, kind, locale, originalQuery, allowModel);
}

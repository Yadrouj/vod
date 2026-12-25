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
      const description = padded(card.overview && card.overview === localized ? card.overview : [card.overview, localized].join(" "));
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

async function discoverCatalog(query: string, kind: DiscoverKind, locale: Locale) {
  const intent = discoverIntent(query, kind);
  const [video, music] = await Promise.all([
    intent.video ? loadVideoRows() : [],
    intent.music ? loadMusicRows().catch(error => { if (!intent.video) throw error; return []; }) : [],
  ]);
  return rankDiscoveries(video, intent, locale, music);
}

// The custom server and Next's route bundle have separate module caches.
// Share a loader (including refresh checks), never a stale copy of its data.
const runtime = globalThis as typeof globalThis & { sarvnemaDiscovery?: typeof discoverCatalog };
export async function warmDiscovery() {
  runtime.sarvnemaDiscovery = discoverCatalog;
  await loadVideoRows();
}

export function discover(query: string, kind: DiscoverKind, locale: Locale) {
  return (runtime.sarvnemaDiscovery ?? discoverCatalog)(query, kind, locale);
}

import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { combineMusicLibraries, HOSTED_MUSIC_FILE, loadHostedMusic } from "./hosted-music";
import { compareMusicPopularityYear, exactMusicArtist, matchingMusicArtists, musicTextMatches } from "./music-search-ranking";
import { mergeMelodifyCatalog, withRecoveredMusicSources } from "./music-library-merge";
import { searchText, TypoSearchIndex, type SearchMatches } from "./typo-search";
import type { MusicArtist, MusicArtistIndex, MusicIndex, MusicLandingIndex, MusicTrack } from "@/lib/music-types";
import { sousanLibrary } from './sousan-collection';
import { susanRoshanRelease } from './susan-roshan-collection';
import { MusicRelatedIndex } from './music-related-index';
import { applyCurrentMusicReleases } from './current-music-release';
import { applyMusicReleaseBundle } from './bundled-music-release';
import { compareMusicFreshness } from './music-freshness.mjs';
import { groupMusicCatalog } from './music-artist-groups';

const DATA_FILE = path.join(process.cwd(), "public", "data", "music-index.json");
const LANDING_DATA_FILE = path.join(process.cwd(), "public", "data", "music-landing.json");
const HOME_DATA_FILE = path.join(process.cwd(), "public", "data", "music-home.json");
const ARTIST_DATA_FILE = path.join(process.cwd(), "public", "data", "music-artists.json");
const MELODIFY_DATA_FILE = path.join(process.cwd(), "public", "data", "melodify-library.json");
const CHECK_INTERVAL = 30_000;
const cache: FileCache<MusicIndex> = {};
const melodifyCache: FileCache<MusicIndex> = {};
const landingCache: FileCache<MusicLandingIndex> = {};
const homeCache: FileCache<MusicLandingIndex> = {};
const artistCache: FileCache<MusicArtistIndex> = {};

const emptyIndex: MusicIndex = {
  version: 1,
  source: "multi-source",
  updatedAt: "",
  scanned: { musicPages: 0, videoPages: 0, full: false },
  tracks: [],
  artists: [],
  categories: [],
};

export async function loadMusicIndex(): Promise<MusicIndex> {
  const now = Date.now();
  if (cache.value && cache.checkedAt && now - cache.checkedAt < CHECK_INTERVAL) return cache.value;
  // At cold start several App Router requests can arrive together. Sharing the
  // one file read + JSON parse avoids multiplying a large catalog parse and
  // makes the first music navigation predictable.
  if (cache.refreshing) return cache.value ?? cache.refreshing;
  cache.refreshing = (async () => {
    try {
      const [info, libraryInfo] = await Promise.all([stat(DATA_FILE), musicLibraryStamp()]);
      if (!cache.value || cache.mtimeMs !== info.mtimeMs || cache.libraryMtimeMs !== libraryInfo?.mtimeMs) {
        cache.mtimeMs = info.mtimeMs;
        cache.libraryMtimeMs = libraryInfo?.mtimeMs;
        cache.value = Promise.all([
          readFile(DATA_FILE, "utf8").then((data) => JSON.parse(data) as MusicIndex),
          loadMelodifyCatalog(libraryInfo?.mtimeMs),
        ]).then(([base, melodify]) => groupMusicCatalog(applyMusicReleaseBundle(mergeMelodifyCatalog(applyCurrentMusicReleases(base), melodify), susanRoshanRelease)));
      }
      return await cache.value;
    } catch {
      return emptyIndex;
    } finally {
      cache.checkedAt = Date.now();
      cache.refreshing = undefined;
    }
  })();
  return cache.refreshing;
}

const musicTrackLookups = new WeakMap<MusicIndex, Map<string, MusicTrack | null>>();

export function findMusicTrack(index: MusicIndex, id: string): MusicTrack | null {
  let lookup = musicTrackLookups.get(index);
  if (!lookup) {
    lookup = new Map();
    for (const track of index.tracks) for (const alias of track.idAliases ?? []) {
      lookup.set(alias, lookup.has(alias) && lookup.get(alias) !== track ? null : track);
    }
    for (const track of index.tracks) lookup.set(track.id, track);
    musicTrackLookups.set(index, lookup);
  }
  const track = lookup.get(id);
  return track ? normalizeMusicTrack(track) : null;
}

/** Lightweight payload used by /music before a visitor starts a full search. */
export async function loadMusicLandingIndex(): Promise<MusicLandingIndex> {
  return loadCompactMusicIndex(LANDING_DATA_FILE, landingCache);
}

/** Minimal selection used on the film landing's music rail. */
export async function loadMusicHomeIndex(): Promise<MusicLandingIndex> {
  return loadCompactMusicIndex(HOME_DATA_FILE, homeCache);
}

/**
 * Artist pages need playable tracks but not every alternate source in the
 * archive. This small index avoids parsing the full media catalog on clicks.
 */
export async function loadMusicArtistIndex(): Promise<MusicArtistIndex> {
  return loadCompactMusicIndex(ARTIST_DATA_FILE, artistCache);
}

export function findMusicArtist(index: MusicIndex, slug: string): MusicArtist | null {
  const direct = index.artists.find(artist => artist.slug === slug) ??
    index.artists.find(artist => artist.aliases?.includes(slug));
  if (direct) return direct;

  const normalizedSlug = musicSlug(slug);
  const matchingTracks = index.tracks.map(normalizeMusicTrack).filter((track) => track.artists.some((artist) => artist.slug === normalizedSlug || artist.aliases?.some((alias) => musicSlug(alias) === normalizedSlug)));
  const firstMatch = matchingTracks[0]?.artists.find((artist) => artist.slug === normalizedSlug || artist.aliases?.some((alias) => musicSlug(alias) === normalizedSlug));
  if (!firstMatch) return null;
  return {
    ...firstMatch,
    coverUrl: matchingTracks.find((track) => track.coverUrl)?.coverUrl ?? null,
    profileImageUrl: matchingTracks.find((track) => track.coverUrl)?.coverUrl ?? null,
    profileSourceUrl: firstMatch.sourceUrl,
    trackIds: matchingTracks.filter((track) => track.artists.some((artist) => artist.slug === normalizedSlug || artist.aliases?.some((alias) => musicSlug(alias) === normalizedSlug))).map((track) => track.id),
    categories: [...new Set(matchingTracks.flatMap((track) => [track.category, ...(track.moods ?? [])]).filter(Boolean))],
  };
}

export function musicForArtist(index: MusicIndex, slug: string) {
  const artist = findMusicArtist(index, slug);
  const identity = new Set([musicSlug(slug), artist?.slug, ...(artist?.aliases ?? [])].filter((value): value is string => Boolean(value)).map(musicSlug));
  const tracks = index.tracks
    .filter((rawTrack) => {
      const normalizedTrack = normalizeMusicTrack(rawTrack);
      return rawTrack.artists.some((item) => identity.has(musicSlug(item.slug)) || item.aliases?.some((alias) => identity.has(musicSlug(alias))))
        || normalizedTrack.artists.some((item) => identity.has(musicSlug(item.slug)) || item.aliases?.some((alias) => identity.has(musicSlug(alias))));
    })
    .map(normalizeMusicTrack);
  return rankArtistTracks(tracks);
}

/** A singer page is a discography, not a discovery shelf. Avoid shuffling
 * the same singer's work according to the number of different cover images. */
export function rankArtistTracks(tracks: MusicTrack[]) {
  const rows = [...new Map(tracks.map(track => [track.id,track])).values()].map(normalizeMusicTrack);
  const playable = (track:MusicTrack) => Number(track.sources.some(s=>s.url && s.playback!==false && s.available!==false));
  return rows.sort((a,b) => playable(b) - playable(a)
    || Number(a.artists.length>1) - Number(b.artists.length>1)
    || compareMusicPopularityYear(a,b)
    || (a.persianTitle || a.title).localeCompare(b.persianTitle || b.title,'fa'));
}

export function musicForArtistIndex(index: MusicArtistIndex, slug: string) {
  const artist = findMusicArtist(index, slug);
  const aliases = new Set([slug, artist?.slug, ...(artist?.aliases ?? [])]
    .filter((value): value is string => Boolean(value))
    .map(musicSlug));
  const ids = [...aliases].flatMap((value) => index.artistTrackIds?.[value] ?? []);
  const byId = new Map(index.tracks.map((track) => [track.id, track]));
  const seen = new Set<string>();
  const tracks: MusicTrack[] = [];
  for (const id of ids) {
    const track = byId.get(id);
    if (!track || seen.has(track.id)) continue;
    seen.add(track.id);
    tracks.push(track);
  }
  return rankArtistTracks(tracks);
}

type MusicSearchDocument = { track: MusicTrack; text: string; title: string; artists: string };
const musicDocuments = new WeakMap<MusicIndex, { documents: MusicSearchDocument[]; matcher?: TypoSearchIndex<MusicTrack> }>();
/** Immutable catalog identity invalidates this index on a daily catalog refresh.
 * Normalize and sort once, not 27k tracks on every keystroke. Five relevance
 * buckets preserve the existing relevance > popularity > year ordering. */
export function searchMusic(index: MusicIndex, query: string, kind = "all", category = "all") {
  return resolveMusicSearch(index, query, kind, category).items;
}

export function resolveMusicSearch(index: MusicIndex, query: string, kind = "all", category = "all") {
  let cached = musicDocuments.get(index);
  if (!cached) {
    const documents = index.tracks.map(normalizeMusicTrack)
      .sort((a, b) => compareMusicPopularityYear(a, b)
        || Number(Boolean(b.coverUrl)) - Number(Boolean(a.coverUrl)) || a.title.localeCompare(b.title))
      .map(track => ({ track, text: musicSearchText(track),
        title: searchText([track.title, track.persianTitle].join(" ")),
        artists: searchText(track.artists.flatMap(artist => [artist.name, artist.slug, ...(artist.aliases ?? [])]).join(" ")) }));
    cached = { documents };
    musicDocuments.set(index, cached);
  }
  // A normal submitted search should not index alternative spellings for the
  // entire library or build a Set containing every track on a category page.
  const raw = query.trim(), key = searchText(raw.slice(0,160));
  let docs = raw ? cached.documents.filter(doc => musicTextMatches(doc.text, key)) : cached.documents;
  let result: Pick<SearchMatches<MusicTrack>,"corrections"|"matchedQuery"|"mode"> =
    { corrections: [], matchedQuery: key, mode: docs.length ? "exact" : "none" };
  if (raw && !docs.length && key.length >= 3 && !matchingMusicArtists(index.artists, key).length) {
    cached.matcher ??= new TypoSearchIndex(cached.documents.slice(0, 8000).map(document => ({ item: document.track, text: document.text,
      names: [document.track.title, document.track.persianTitle ?? "", document.track.album?.title ?? "", ...document.track.artists.flatMap(artist => [artist.name, artist.slug, ...(artist.aliases ?? [])])],
    })), musicTextMatches);
    const search = cached.matcher.search(query);
    const corrected = searchText(search.matchedQuery);
    docs = search.items.length && corrected ? cached.documents.filter(doc => musicTextMatches(doc.text, corrected)) : [];
    result = {corrections:search.corrections, matchedQuery:search.matchedQuery, mode:search.mode};
  }
  const needle = searchText(result.matchedQuery);
  const exactArtist = exactMusicArtist(index.artists, needle);
  const buckets: MusicTrack[][] = [[], [], [], [], []];
  for (const document of docs) {
    const { track } = document;
    if (kind !== "all" && track.kind !== kind) continue;
    if (category && category !== "all" && ![track.category, ...(track.moods ?? [])].some((value) => value === category)) continue;
    const rank = !needle || (exactArtist && track.artists.some(a => a.slug === exactArtist.slug)) ? 0
      : document.title === needle ? 1 : document.title.startsWith(needle) ? 2 : document.artists.startsWith(needle) ? 3 : 4;
    buckets[rank].push(track);
  }
  return { ...result, items: buckets.flat() };
}

export function selectMusicShelfTracks(tracks: MusicTrack[], limit = 15) {
  const now = Date.now();
  const playable = [...tracks]
    .map(normalizeMusicTrack)
    .filter((track) => track.sources.some((source) => source.kind === "stream" && source.available !== false))
    .sort((left, right) => compareMusicFreshness(left, right, now));
  // Archive imports often contain generic "Various Artists"/unknown entries
  // with a shared catalogue cover. Prefer named performers whenever the shelf
  // has enough of them, while retaining that fallback for sparse categories.
  const namedArtists = playable.filter((track) => !isLowValueMusicArtist(track));
  const candidates = namedArtists.length >= Math.min(6, limit) ? namedArtists : playable;
  return diversifyMusicTracks(candidates, limit);
}

const relatedIndexes = new WeakMap<MusicIndex, MusicRelatedIndex>();
export function relatedMusic(index: MusicIndex, track: MusicTrack, limit = 12) {
  let related = relatedIndexes.get(index);
  if (!related) {
    related = new MusicRelatedIndex(index.tracks.map(normalizeMusicTrack));
    relatedIndexes.set(index, related);
  }
  return related.related(normalizeMusicTrack(track), limit);
}

/**
 * World of Music sometimes publishes a multi-artist album under the single
 * artist "Various Artists" and puts the real performer before `---` in the
 * track title. Normalize that legacy shape at read time so old catalogs are
 * immediately useful without requiring a full re-scrape.
 */
export function normalizeMusicTrack(track: MusicTrack): MusicTrack {
  track = withRecoveredMusicSources(track);
  const isVarious = track.artists.length === 1 && musicSlug(track.artists[0]?.slug || track.artists[0]?.name) === "various-artists";
  const match = isVarious ? track.title.match(/^\s*(.+?)\s+---\s+(.+?)\s*$/u) : null;
  if (!match) return track;

  const names = match[1]
    .split(/\s*;\s*|\s+&\s+|\s+\band\b\s+/iu)
    .map((value) => value.trim())
    .filter(Boolean);
  if (!names.length) return track;

  const artists = names.map((name) => ({
    name,
    slug: musicSlug(name),
    sourceUrl: track.sourceUrl,
    aliases: [],
  }));
  const title = match[2].trim();
  return {
    ...track,
    title,
    persianTitle: track.persianTitle === track.title ? title : track.persianTitle,
    artist: artists[0],
    artists,
  };
}

/**
 * Selects a shelf in round-robin order by artist and prefers a new cover or
 * album before reusing an image. This prevents one album/artist from filling
 * an entire landing rail while preserving every track for full pages.
 */
export function diversifyMusicTracks(tracks: MusicTrack[], limit = tracks.length) {
  const normalized = tracks.map(normalizeMusicTrack);
  const groups = new Map<string, MusicTrack[]>();
  const seenIds = new Set<string>();
  for (const track of normalized) {
    if (seenIds.has(track.id)) continue;
    seenIds.add(track.id);
    const key = track.artists.map((artist) => musicSlug(artist.slug || artist.name)).sort().join("|") || track.album?.id || track.id;
    const group = groups.get(key) ?? [];
    group.push(track);
    groups.set(key, group);
  }

  const buckets = [...groups.values()].sort((left, right) => artistGroupPriority(left) - artistGroupPriority(right));
  const selected: MusicTrack[] = [];
  const usedCovers = new Set<string>();
  const usedTrackIds = new Set<string>();
  const target = Math.max(0, Math.min(limit, normalized.length));

  while (selected.length < target) {
    let added = false;
    for (const bucket of buckets) {
      const candidate = bucket.find((track) => !usedTrackIds.has(track.id) && !usedCovers.has(artKey(track)));
      if (!candidate) continue;
      selected.push(candidate);
      usedTrackIds.add(candidate.id);
      usedCovers.add(artKey(candidate));
      added = true;
      if (selected.length >= target) break;
    }
    if (added) continue;

    // Once all distinct artwork is represented, continue round-robin so a
    // full artist page still contains every track instead of dropping items.
    for (const bucket of buckets) {
      const candidate = bucket.find((track) => !usedTrackIds.has(track.id));
      if (!candidate) continue;
      selected.push(candidate);
      usedTrackIds.add(candidate.id);
      if (selected.length >= target) break;
    }
    if (!added && selected.length >= normalized.length) break;
  }
  return selected;
}

export function relatedMusicArtists(index: MusicIndex, artist: MusicArtist, limit = 12) {
  const ownTracks = musicForArtist(index, artist.slug);
  const categories = new Set(ownTracks.map((track) => track.category));
  const ownIdentity = new Set([artist.slug, ...(artist.aliases ?? [])]);
  return index.artists
    .filter((candidate) => ![candidate.slug, ...(candidate.aliases ?? [])].some((slug) => ownIdentity.has(slug)))
    .map((candidate) => {
      const sharedCategories = candidate.categories.filter((category) => categories.has(category)).length;
      return { candidate, score: sharedCategories * 100 + Math.min(candidate.trackIds.length, 80) };
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || right.candidate.trackIds.length - left.candidate.trackIds.length)
    .slice(0, limit)
    .map((item) => item.candidate);
}

/** Uses compact artist metadata, so artist pages do not scan the whole archive twice. */
export function relatedMusicArtistsIndex(index: Pick<MusicIndex, "artists">, artist: MusicArtist, limit = 12) {
  const categories = new Set(artist.categories);
  const identity = new Set([artist.slug, ...(artist.aliases ?? [])].map(musicSlug));
  return index.artists
    .filter((candidate) => ![candidate.slug, ...(candidate.aliases ?? [])].some((value) => identity.has(musicSlug(value))))
    .map((candidate) => ({
      candidate,
      score: candidate.categories.filter((category) => categories.has(category)).length * 100 + Math.min(artistTrackCount(candidate), 80),
    }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || artistTrackCount(right.candidate) - artistTrackCount(left.candidate))
    .slice(0, limit)
    .map((item) => item.candidate);
}

function musicSearchText(track: MusicTrack) {
  return searchText([
    track.title,
    track.persianTitle,
    track.album?.title,
    track.category,
    ...(track.moods ?? []),
    ...track.artists.flatMap((artist) => [artist.name, artist.slug]),
    ...track.artists.flatMap((artist) => artist.aliases ?? []),
  ].join(" "), 1600);
}

function artKey(track: MusicTrack) {
  return track.coverUrl || track.album?.id || track.id;
}

function artistGroupPriority(bucket: MusicTrack[]) {
  const name = bucket[0]?.artists.map((artist) => artist.name).join(" ") ?? "";
  return /^(?:various artists|unknown(?: artist)?|هنرمند نامشخص|srv[a-z]*|\d+|full\b|best\s+of\b|remix\b|mix\b)/iu.test(name.trim()) ? 1 : 0;
}

function isLowValueMusicArtist(track: MusicTrack) {
  const names = track.artists.map((artist) => artist.name).join(" ");
  return /^(?:various artists|foreign artist|unknown(?: artist)?|هنرمند نامشخص|srv[a-z]*|\d+|full\b|best\s+of\b|remix\b|mix\b)/iu.test(names.trim());
}

export function artistTrackCount(artist: Pick<MusicArtist, "trackIds" | "trackCount">) {
  return artist.trackCount ?? artist.trackIds.length;
}

function musicSlug(value: string) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u064a\u0649]/g, "\u06cc")
    .replace(/\u0643/g, "\u06a9")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

type FileCache<T> = {
  checkedAt?: number;
  mtimeMs?: number;
  libraryMtimeMs?: number;
  value?: Promise<T>;
  refreshing?: Promise<T>;
};

async function loadCompactMusicIndex<T extends MusicLandingIndex | MusicArtistIndex>(file: string, compactCache: FileCache<T>): Promise<T> {
  const now = Date.now();
  if (compactCache.value && compactCache.checkedAt && now - compactCache.checkedAt < CHECK_INTERVAL) return compactCache.value;
  if (compactCache.refreshing) return compactCache.value ?? compactCache.refreshing;
  compactCache.refreshing = (async () => {
    try {
      const [info, libraryInfo] = await Promise.all([stat(file), musicLibraryStamp()]);
      if (!compactCache.value || compactCache.mtimeMs !== info.mtimeMs || compactCache.libraryMtimeMs !== libraryInfo?.mtimeMs) {
        compactCache.mtimeMs = info.mtimeMs;
        compactCache.libraryMtimeMs = libraryInfo?.mtimeMs;
        compactCache.value = Promise.all([
          readFile(file, "utf8").then((data) => JSON.parse(data) as T),
          loadMelodifyCatalog(libraryInfo?.mtimeMs),
        ]).then(([base, melodify]) => groupMusicCatalog(applyMusicReleaseBundle(mergeMelodifyCatalog(applyCurrentMusicReleases(base), melodify), susanRoshanRelease)));
      }
      return await compactCache.value;
    } catch {
      // A catalog refresh can briefly precede the compact index write. The
      // correct fallback keeps the landing available instead of failing.
      return {
        ...emptyIndex,
        archiveStats: { tracks: 0, artists: 0, videos: 0 },
        scope: "landing",
      } as T;
    } finally {
      compactCache.checkedAt = Date.now();
      compactCache.refreshing = undefined;
    }
  })();
  return compactCache.refreshing;
}

async function loadMelodifyCatalog(expectedMtimeMs?: number): Promise<MusicIndex> {
  const now = Date.now();
  if (melodifyCache.value && melodifyCache.mtimeMs === expectedMtimeMs && melodifyCache.checkedAt && now - melodifyCache.checkedAt < CHECK_INTERVAL) return melodifyCache.value;
  if (melodifyCache.refreshing) return melodifyCache.refreshing;
  melodifyCache.refreshing = (async () => {
    try {
      const info = await musicLibraryStamp();
      if (!melodifyCache.value || melodifyCache.mtimeMs !== info.mtimeMs) {
        melodifyCache.mtimeMs = info.mtimeMs;
        melodifyCache.value = Promise.all([
          readFile(MELODIFY_DATA_FILE, "utf8").then((data) => JSON.parse(data) as MusicIndex).catch(() => emptyIndex),
          loadHostedMusic(),
        ]).then(([base, hosted]) => combineMusicLibraries(combineMusicLibraries(base, hosted), sousanLibrary));
      }
      return await melodifyCache.value;
    } catch {
      return emptyIndex;
    } finally {
      melodifyCache.checkedAt = Date.now();
      melodifyCache.refreshing = undefined;
    }
  })();
  return melodifyCache.refreshing;
}

async function musicLibraryStamp() {
  const files = await Promise.all([MELODIFY_DATA_FILE, HOSTED_MUSIC_FILE].map(file => stat(file).catch(() => null)));
  return { mtimeMs: files.reduce((sum, info) => sum + (info?.mtimeMs ?? 0), 0) };
}

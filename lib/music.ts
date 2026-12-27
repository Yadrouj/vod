import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { combineMusicLibraries, loadHostedMusic, withHostedRecovery } from "./hosted-music";
import { readFileSnapshot, type FileSnapshot } from "./file-snapshot";
import { compareMusicPopularityYear, exactMusicArtist, matchingMusicArtists, musicTextMatches } from "./music-search-ranking";
import { mergeMelodifyCatalog, withRecoveredMusicSources } from "./music-library-merge";
import { withCatalogRecovery } from "./music-catalog-recovery";
import { availableMusicLibrary, withLocalFiles, withoutLocalFiles } from "./music-library-availability";
import { hasMusicPlayback } from "./music-availability";
import { searchText, TypoSearchIndex, type SearchMatches } from "./typo-search";
import type { MusicArtist, MusicArtistIndex, MusicIndex, MusicLandingIndex, MusicTrack } from "@/lib/music-types";
import { sousanLibrary } from './sousan-collection';
import { susanRoshanRelease } from './susan-roshan-collection';
import { MusicRelatedIndex } from './music-related-index';
import { applyCurrentMusicReleases } from './current-music-release';
import { applyMusicReleaseBundle, inheritAppliedMusicReleases } from './bundled-music-release';
import { compareMusicFreshness } from './music-freshness.mjs';
import { groupMusicCatalog } from './music-artist-groups';
import { loadCreatorProfiles } from './creator-profile-store';
import { resolveArtistIdentity } from './music-artist-identity';
import { normalizeMusicCredits } from './music-track-artists';
import { includeIndianLibrary } from './indian-catalog';

const DATA_FILE = path.join(process.cwd(), "public", "data", "music-index.json");
const LANDING_DATA_FILE = path.join(process.cwd(), "public", "data", "music-landing.json");
const HOME_DATA_FILE = path.join(process.cwd(), "public", "data", "music-home.json");
const ARTIST_DATA_FILE = path.join(process.cwd(), "public", "data", "music-artists.json");
const MELODIFY_DATA_FILE = path.join(process.cwd(), "public", "data", "melodify-library.json");
const CHECK_INTERVAL = 30_000;
const cache: FileCache<MusicIndex> = {};
const melodifyCache: FileSnapshot<MusicIndex> = {};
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
const emptyLanding: MusicLandingIndex = { ...emptyIndex, scope: "landing", archiveStats: { tracks: 0, artists: 0, videos: 0 } };
const emptyHome: MusicLandingIndex = { ...emptyLanding, scope: "home" };
const emptyArtists: MusicArtistIndex = { ...emptyIndex, scope: "artist", artistTrackIds: {} };

// Pages and media handlers can otherwise keep independent copies of the same
// large JSON files and computed search / recommendation indexes in production.
function createMusicLoaders() {
  return {
    file: DATA_FILE,
    imports: () => readFileSnapshot(MELODIFY_DATA_FILE, melodifyCache).catch(() => emptyIndex).then(includeIndianLibrary),
    fallback: () => artistCache.value && !cache.value
      ? loadMusicSnapshot(ARTIST_DATA_FILE, artistCache, emptyArtists)
      : loadMusicSnapshot(DATA_FILE, cache, emptyIndex),
    full: () => loadMusicSnapshot(DATA_FILE, cache, emptyIndex),
    landing: () => loadMusicSnapshot(LANDING_DATA_FILE, landingCache, emptyLanding),
    home: () => loadMusicSnapshot(HOME_DATA_FILE, homeCache, emptyHome),
    artists: () => loadMusicSnapshot(ARTIST_DATA_FILE, artistCache, emptyArtists),
    musicTrackLookups: new WeakMap<MusicIndex, Map<string, number | null>>(),
    sourceUpdates: new WeakMap<MusicIndex, Map<string, MusicTrack>>(),
    musicDocuments: new WeakMap<MusicIndex, { documents: MusicSearchDocument[]; matcher?: TypoSearchIndex<MusicTrack> }>(),
    relatedIndexes: new WeakMap<MusicIndex, MusicRelatedIndex>(),
  };
}

const runtime = globalThis as typeof globalThis & { sarvnemaMusicCatalog?: ReturnType<typeof createMusicLoaders> };
const loaders = process.env.NODE_ENV === "production" && runtime.sarvnemaMusicCatalog?.file === DATA_FILE
  ? runtime.sarvnemaMusicCatalog : createMusicLoaders();
if (process.env.NODE_ENV === "production") runtime.sarvnemaMusicCatalog = loaders;
const { musicTrackLookups, musicDocuments, relatedIndexes, sourceUpdates } = loaders;

export async function loadMusicIndex(): Promise<MusicIndex> {
  return loaders.full();
}

function indexedTrack(index: MusicIndex, id: string) {
  let lookup = musicTrackLookups.get(index);
  if (!lookup) {
    lookup = new Map();
    for (const [position, track] of index.tracks.entries()) for (const alias of track.idAliases ?? []) {
      lookup.set(alias, lookup.has(alias) && lookup.get(alias) !== position ? null : position);
    }
    for (const [position, track] of index.tracks.entries()) lookup.set(track.id, position);
    musicTrackLookups.set(index, lookup);
  }
  const position = lookup.get(id);
  return position == null ? null : index.tracks[position];
}

export function findMusicTrack(index: MusicIndex, id: string): MusicTrack | null {
  const track = indexedTrack(index, id);
  return track ? normalizeMusicTrack(track) : null;
}

/** Look up only exact import IDs. The file-serving path rechecks the requested
 * file itself, independently of the 30-second catalogue availability cache. */
export async function importedMusicTrack(id: string): Promise<MusicTrack | null> {
  if (id.length > 100 || !/^(?:melodify-\d+|indian-[a-z0-9]+(?:-[a-z0-9]+)*)$/u.test(id)) return null;
  const track = indexedTrack(await loaders.imports(), id);
  return track?.id === id && track.kind === "track" ? track : null;
}

/** Resolve verified alternatives directly, then reuse a loaded full or artist
 * snapshot for sources matched by edition, singer and title. */
export async function importedMusicFallback(track: MusicTrack): Promise<MusicTrack> {
  const reviewed = withRecoveredMusicSources(track);
  if (reviewed.sources.some(source => source.provider !== "melodify" && source.available !== false &&
    source.playback !== false && source.kind === "stream")) return reviewed;
  return findMusicTrack(await loaders.fallback(), track.id) ?? reviewed;
}

/** Lightweight payload used by /music before a visitor starts a full search. */
export async function loadMusicLandingIndex(): Promise<MusicLandingIndex> {
  return loaders.landing();
}

/** Minimal selection used on the film landing's music rail. */
export async function loadMusicHomeIndex(): Promise<MusicLandingIndex> {
  return loaders.home();
}

/**
 * Artist pages need playable tracks but not every alternate source in the
 * archive. This small index avoids parsing the full media catalog on clicks.
 */
export async function loadMusicArtistIndex(): Promise<MusicArtistIndex> {
  return loaders.artists();
}

export function findMusicArtist(index: MusicIndex, slug: string): MusicArtist | null {
  const direct = resolveArtistIdentity(index.artists,slug);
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
      return rawTrack.artists.some((item) => identity.has(musicSlug(item.slug)))
        || normalizedTrack.artists.some((item) => identity.has(musicSlug(item.slug)));
    })
    .map(normalizeMusicTrack);
  return rankArtistTracks(tracks);
}

/** A singer page is a discography, not a discovery shelf. Avoid shuffling
 * the same singer's work according to the number of different cover images. */
export function rankArtistTracks(tracks: MusicTrack[]) {
  const rows = [...new Map(tracks.map(track => [track.id,track])).values()].map(normalizeMusicTrack);
  const playable = (track:MusicTrack) => Number(hasMusicPlayback(track));
  return rows.sort((a,b) => playable(b) - playable(a)
    || Number(a.artists.length>1) - Number(b.artists.length>1)
    || compareMusicPopularityYear(a,b)
    || (a.persianTitle || a.title).localeCompare(b.persianTitle || b.title,'fa'));
}

export function musicForArtistIndex(index: MusicArtistIndex, slug: string) {
  const artist = findMusicArtist(index, slug);
  if (!artist) return [];
  const ids = index.artistTrackIds?.[artist.slug] ?? artist.trackIds;
  const seen = new Set<string>();
  const tracks: MusicTrack[] = [];
  for (const id of ids) {
    const track = indexedTrack(index, id);
    if (!track || track.id !== id || seen.has(track.id) || !track.artists.some(ref=>ref.slug===artist.slug)) continue;
    seen.add(track.id);
    tracks.push(track);
  }
  return rankArtistTracks(tracks);
}

type MusicSearchDocument = { track: MusicTrack; text: string; title: string; artists: string };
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
  const exactArtist = exactMusicArtist(index.artists, raw) ?? exactMusicArtist(index.artists, needle);
  const buckets: MusicTrack[][] = [[], [], [], [], []];
  const updates = sourceUpdates.get(index);
  for (const document of docs) {
    const { track } = document;
    if (kind !== "all" && track.kind !== kind) continue;
    if (category && category !== "all" && ![track.category, ...(track.moods ?? [])].some((value) => value === category)) continue;
    if (exactArtist && !track.artists.some(a=>a.slug===exactArtist.slug)) continue;
    const rank = !needle || (exactArtist && track.artists.some(a => a.slug === exactArtist.slug)) ? 0
      : document.title === needle ? 1 : document.title.startsWith(needle) ? 2 : document.artists.startsWith(needle) ? 3 : 4;
    buckets[rank].push(updates?.get(track.id) ?? track);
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

export function relatedMusic(index: MusicIndex, track: MusicTrack, limit = 12) {
  let related = relatedIndexes.get(index);
  if (!related) {
    related = new MusicRelatedIndex(index.tracks.map(normalizeMusicTrack));
    relatedIndexes.set(index, related);
  }
  const matches = related.related(normalizeMusicTrack(track), limit);
  const updates = sourceUpdates.get(index);
  return updates ? matches.map(item => updates.get(item.id) ?? item) : matches;
}

/**
 * World of Music sometimes publishes a multi-artist album under the single
 * artist "Various Artists" and puts the real performer before `---` in the
 * track title. Normalize that legacy shape at read time so old catalogs are
 * immediately useful without requiring a full re-scrape.
 */
export function normalizeMusicTrack(track: MusicTrack): MusicTrack {
  return normalizeMusicCredits(withRecoveredMusicSources(track));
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
    ...(track.searchAliases ?? []),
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
  identities?: unknown;
  checkedAt?: number;
  mtimeMs?: number;
  library?: MusicIndex;
  inventory?: MusicIndex;
  value?: T;
  refreshing?: Promise<T>;
};

// Inventory edits change sources only. Track positions, text, credits and
// recommendation scores stay valid. Reuse the large derived indexes while
// keeping the changed source records separate for each immutable snapshot.
function updateMusicInventory<T extends MusicIndex>(previous: T, inventory: MusicIndex): T {
  const next = withLocalFiles(previous, inventory);
  if (next === previous) return previous;
  const positions = musicTrackLookups.get(previous);
  if (positions) musicTrackLookups.set(next, positions);
  const search = musicDocuments.get(previous);
  const related = relatedIndexes.get(previous);
  if (search || related) {
    if (search) musicDocuments.set(next, search);
    if (related) relatedIndexes.set(next, related);
    const updates = new Map(sourceUpdates.get(previous));
    for (let i = 0; i < next.tracks.length; i++) {
      const track = next.tracks[i];
      if (track !== previous.tracks[i]) updates.set(track.id, normalizeMusicTrack(track));
    }
    sourceUpdates.set(next, updates);
  }
  return inheritAppliedMusicReleases(previous, next);
}

// Share cold reads. During a refresh other requests can still render the last
// successful catalog. Publish its revision only after parsing and merging.
async function loadMusicSnapshot<T extends MusicIndex>(file: string, snapshot: FileCache<T>, fallback: T): Promise<T> {
  if (snapshot.value && snapshot.checkedAt && Date.now() - snapshot.checkedAt < CHECK_INTERVAL) return snapshot.value;
  if (snapshot.refreshing) return snapshot.value ?? snapshot.refreshing;
  snapshot.refreshing = (async () => {
    try {
      const [info, { library, inventory }, creators] = await Promise.all([stat(file), loadMelodifyCatalog(), loadCreatorProfiles()]);
      const complete = file === DATA_FILE || file === ARTIST_DATA_FILE;
      if (snapshot.value && snapshot.mtimeMs === info.mtimeMs && snapshot.library === library && snapshot.identities === creators) {
        if (snapshot.inventory === inventory) return snapshot.value;
        // The large catalogues already include every imported title. Changing
        // one mounted file must not reparse them or rebuild artist memberships.
        if (complete) {
          snapshot.value = updateMusicInventory(snapshot.value, inventory);
          snapshot.inventory = inventory;
          return snapshot.value;
        }
      }
      const base = JSON.parse(await readFile(file, "utf8")) as T;
      const current = applyCurrentMusicReleases(base);
      // Only complete song lists can disambiguate recordings. Keep the compact
      // homepage and landing snapshots independent of catalogue reconciliation.
      const enriched = complete ? withCatalogRecovery(current, library) : library;
      const merged = mergeMelodifyCatalog(current, withLocalFiles(enriched, inventory));
      const value = groupMusicCatalog(applyMusicReleaseBundle(merged, susanRoshanRelease), creators.singers);
      Object.assign(snapshot, { value, mtimeMs: info.mtimeMs, library, inventory, identities: creators });
      return value;
    } catch {
      return snapshot.value ?? fallback;
    } finally {
      snapshot.checkedAt = Date.now();
      snapshot.refreshing = undefined;
    }
  })();
  return snapshot.refreshing;
}

let combined: { base: MusicIndex; hosted: MusicIndex | null; value: MusicIndex } | undefined;
async function loadMelodifyCatalog() {
  const [base, hosted] = await Promise.all([
    loaders.imports(),
    loadHostedMusic(),
  ]);
  if (combined?.base !== base || combined.hosted !== hosted) {
    const restored = withHostedRecovery(withoutLocalFiles(base), hosted);
    const value = combineMusicLibraries(combineMusicLibraries(restored, hosted), sousanLibrary);
    combined = { base, hosted, value };
  }
  return { library: combined.value, inventory: await availableMusicLibrary(base) };
}

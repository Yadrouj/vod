import { isHostedFileUrl } from "./hosted-music";
import { hasMusicPlayback } from "./music-availability";
import { reviewedMusicSources } from "./music-library-merge";
import type { MusicIndex, MusicSource, MusicTrack } from "./music-types";

// Reviewed credits from this import. Latin filenames contain the title followed
// by a singer, while public catalogues may spell their Persian name differently.
// Do not infer a transliteration, or treat two similar artist names as aliases.
const credits = new Map(Object.entries({
  "فرهاد": "farhad", "ایوان بند": "evan-band", "ناصر زینلی": "naser-zeynali",
  "روزبه نعمت اللهی": "roozbeh-nematollahi", "میثم ابراهیمی": "meysam-ebrahimi",
  "سون بند": "7-band", "رستاک حلاج": "rastaak", "آرش ای پی": "arash-ap",
  "دارکوب بند": "daarkoob-band", "امیرعباس گلاب": "amir-abbas-golab",
  "گروه امو": "emo-band", "ناصر عبدالهی": "naser-abdollahi",
  "احسان دریا دل": "ehsan-daryadel", "دال بند": "daal-band", "مسیح و آرش": "masih-arash-ap",
}));

// Multiple hosted albums contain these songs. Reuse only the reviewed copy
// and still require an exact identity and a configured, available archive.
const albumCopies = new Map(Object.entries({
  "melodify-21242": "hosted-e74b789db404da3303fe",
  "melodify-36091": "hosted-ca4cf64c17da527263b3",
  "melodify-52124": "hosted-8e6b1a9aa883d9c8b0e6",
  "melodify-60181": "hosted-f3b91c7d1db4af992c3b",
  "melodify-62848": "hosted-ea38e41e08464a8f3685",
  "melodify-134054": "hosted-e4227b364ad3b2f0287d",
  "melodify-375122": "hosted-af7988351e0ff6fd86dd",
}));
const identity = (value: string) => value.normalize("NFKC").toLowerCase()
  .replace(/[يى]/gu, "ی").replace(/ك/gu, "ک").replace(/[^\p{L}\p{N}]/gu, "");
const edition = /\b(?:remix|rmx|live|concert|acoustic|unplugged|instrumental|karaoke|sped|slowed|remaster(?:ed)?|demo|edit|cover|preview|snippet|mashup|mono|revisited|version)\b|ریمیکس|رمیکس|اجرای زنده|کنسرت|بی[ ‌]*کلام|آنپلاگد|آکوستیک|ورژن|نسخه/iu;
const otherVersion = (value: string) => edition.test(value.replaceAll("_", " "));

function sourcesOf(track: MusicTrack): MusicSource[] {
  const sources: MusicSource[] = [];
  for (const source of track.sources) {
    if (source.kind !== "stream" || source.available === false || source.playback === false) continue;
    if (source.provider === "sarvnema-hosted") {
      if (!process.env.SARVNEMA_MUSIC_TOKEN?.trim() || !isHostedFileUrl(source.url)) continue;
    } else if (!["rozmusic", "musics-fa", "worldofmusic"].includes(source.provider ?? "")) continue;
    try {
      const url = new URL(source.url);
      if (url.protocol !== "https:" || url.username || url.password ||
          !/\.mp3$/i.test(url.pathname) || otherVersion(decodeURIComponent(url.pathname))) continue;
    } catch { continue; }
    const sourcePageUrl = source.sourcePageUrl || track.sourceUrl;
    if (source.provider !== "sarvnema-hosted" && !/^https:\/\//i.test(sourcePageUrl)) continue;
    // Keep the original availability, check date, attribution and media URL.
    sources.push(source.provider === "sarvnema-hosted" ? source : { ...source, sourcePageUrl });
  }
  return sources;
}

type Titles = Map<string, MusicTrack | null>;
type Lookup = { bySlug: Map<string, Titles>; byCredit: Map<string, Titles>; byFilename: Map<string, Titles> };
const lookups = new WeakMap<MusicIndex, Lookup>();

// The full and artist projections share the same immutable library. Rebuild
// this lookup only when its file or mounted inventory changes.
function missingImports(library: MusicIndex): Lookup {
  const cached = lookups.get(library);
  if (cached) return cached;
  const bySlug = new Map<string, Titles>(), byCredit = new Map<string, Titles>(), byFilename = new Map<string, Titles>();
  for (const track of library.tracks) {
    if (!/^melodify-\d+$/.test(track.id) || track.kind !== "track" || track.artists.length !== 1 ||
        hasMusicPlayback(track) || reviewedMusicSources(track.id)?.length) continue;
    const filename = track.sources.find(s => s.provider === "melodify")?.basePath;
    if (!filename || !/\.mp3$/i.test(filename) || identity(filename.slice(0, -4)) !== identity(track.title)) continue;
    const name = track.artist.name.trim();
    if (/\p{Script=Arabic}/u.test(name) && !albumCopies.has(track.id)) {
      const artist = identity(name), file = identity(track.title);
      const files = byFilename.get(artist) ?? new Map<string, MusicTrack | null>();
      files.set(file, files.has(file) ? null : track);
      byFilename.set(artist, files);
    }
    if (otherVersion(track.title + " " + track.persianTitle)) continue;
    const alias = credits.get(name);
    const slug = alias ?? (/^[\p{Script=Latin}0-9]/u.test(name) ? track.artist.slug : "");
    if (!slug) continue;
    const singer = identity(slug);
    if (!alias && identity(name) !== singer) continue;
    const suffix = name === "مسیح و آرش" ? "masiharash" : singer;
    const words = track.title.trim().split(/\s+/);
    let credited = "";
    while (words.length > 1 && credited.length < suffix.length) credited = identity(words.pop()!) + credited;
    if (credited !== suffix) continue;
    const title = identity(words.join(" "));
    if (!title) continue;
    const titles = bySlug.get(slug) ?? new Map<string, MusicTrack | null>();
    titles.set(title, titles.has(title) ? null : track);
    bySlug.set(slug, titles);
    byCredit.set((alias?.replaceAll("-", " ") ?? name).toLowerCase(), titles);
  }
  const lookup = { bySlug, byCredit, byFilename };
  lookups.set(library, lookup);
  return lookup;
}

// Some catalogue headings omit an edition or spell the Persian title
// differently. Use only the exact credited filename, keeping every version
// word. Reject other edits described by either record even if the files agree.
const conflictingEditions = [
  [/زنده|لایو|کنسرت|\b(?:live|concert)\b/iu, /\b(?:live|concert)\b/i],
  [/ریمیکس|رمیکس|\b(?:remix|rmx)\b/iu, /\b(?:remix|rmx)\b/i],
  [/پیانو|\bpiano\b/iu, /\bpiano\b/i],
  [/گیتار|\bguitar\b/iu, /\bguitar\b/i],
  [/آکوستیک|\bacoustic\b/iu, /\bacoustic\b/i],
  [/آنپلاگد|\bunplugged\b/iu, /\bunplugged\b/i],
  [/آهسته|اسلو|\bslow\b/iu, /\bslow\b/i],
  [/(?:نسخه|ورژن) جدید|\bnew version\b/iu, /\bnew version\b/i],
  [/ورژن|نسخه|\bversion\b/iu, /\b(?:version|live|concert|unplugged)\b/i],
];
const unsupported = /کالکشن|گلچین|برنامه|بی[ ‌]*کلام|\b(?:collection|medley|remaster(?:ed)?|demo|edit|cover|preview|snippet|mashup|karaoke|instrumental|sped|slowed|mono|revisited)\b/iu;

function filenameSources(track: MusicTrack, lookup: Map<string, Titles>, matches: Map<MusicTrack, MusicSource[] | null>) {
  if (track.kind !== "track" || track.artists.length !== 1 || !/\p{Script=Arabic}/u.test(track.artist.name)) return;
  const files = lookup.get(identity(track.artist.name));
  if (!files) return;
  const candidates = new Map<MusicTrack, MusicSource[]>();
  for (const source of track.sources) {
    if ((source.provider !== "rozmusic" && source.provider !== "remiixbaz") ||
        source.kind !== "stream" || source.available === false || source.playback === false) continue;
    const sourcePageUrl = source.sourcePageUrl || track.sourceUrl;
    if (!/^https:\/\//i.test(sourcePageUrl)) continue;
    let filename: string;
    try {
      const url = new URL(source.url);
      if (url.protocol !== "https:" || url.username || url.password || !/\.mp3$/i.test(url.pathname)) continue;
      filename = decodeURIComponent(url.pathname.slice(url.pathname.lastIndexOf("/") + 1, -4));
    } catch { continue; }
    const [artist, title, extra] = filename.replace(/(?:\s*\((?:Remi?ixbaz\.com|320|128)\))+$/i, "").split(/\s+-\s+/u);
    if (!artist || !title || extra !== undefined) continue;
    const original = files.get(identity(title + artist));
    if (!original) continue;
    const words = original.title.trim().split(/\s+/);
    const singer = identity(artist);
    let credit = "";
    while (words.length > 1 && credit.length < singer.length) credit = identity(words.pop()!) + credit;
    if (!singer || credit !== singer || identity(words.join(" ")) !== identity(title)) continue;
    const labels = [original.persianTitle, track.title, track.persianTitle, track.album?.title, title].join(" ");
    if (unsupported.test(labels) || conflictingEditions.some(([marker, required]) => marker.test(labels) && !required.test(title))) continue;
    const sources = candidates.get(original) ?? [];
    if (!sources.some(item => item.url === source.url)) sources.push({ ...source, sourcePageUrl });
    candidates.set(original, sources);
  }
  for (const [original, sources] of candidates) matches.set(original, matches.has(original) ? null : sources);
}

/** Reconcile unavailable imports against existing catalogue metadata only.
 * No requests, probes or updates to the mounted data. Never replace a working
 * local source, a reviewed alternative, or an ambiguous recording. */
export function withCatalogRecovery(catalog: MusicIndex, library: MusicIndex): MusicIndex {
  const { bySlug, byCredit, byFilename } = missingImports(library);
  if (!bySlug.size && !byFilename.size) return library;
  const matches = new Map<MusicTrack, MusicSource[] | null>();
  const filenameMatches = new Map<MusicTrack, MusicSource[] | null>();
  const consider = (track: MusicTrack) => {
    const slug = track.artist.slug;
    let titles = bySlug.get(slug);
    let title = track.title;
    if (slug === "various-artists") {
      const split = title.indexOf(" -");
      if (split < 1) return;
      titles = byCredit.get(title.slice(0, split).toLowerCase());
      if (!titles || !(title.startsWith(" - ", split) || title.startsWith(" --- ", split))) return;
      title = title.slice(split + (title.startsWith(" --- ", split) ? 5 : 3));
    }
    if (!titles || track.kind !== "track" || track.artists.length !== 1 || track.id.startsWith("melodify-")) return;
    const original = titles.get(identity(title));
    if (!original || otherVersion([title, track.persianTitle, track.album?.title].join(" "))) return;
    const chosen = albumCopies.get(original.id);
    if (chosen && track.id !== chosen) return;
    const sources = sourcesOf(track);
    if (sources.length) matches.set(original, matches.has(original) ? null : sources);
  };
  for (const track of catalog.tracks) {
    consider(track);
    if (byFilename.size) filenameSources(track, byFilename, filenameMatches);
  }
  for (const track of library.tracks) consider(track);
  for (const [original, sources] of filenameMatches) {
    if (sources && !matches.has(original)) matches.set(original, sources);
  }
  if (!matches.size) return library;
  return { ...library, tracks: library.tracks.map(track => {
    const sources = matches.get(track);
    return sources ? { ...track, sources: [...sources, ...track.sources] } : track;
  }) };
}

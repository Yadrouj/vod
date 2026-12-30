import { indianArtwork, indianMusic, indianMusicSources, indianMusicUpdatedAt, indianSourceHref, indianTrackId, type IndianTrack } from "./indian-music";
import { combineMusicLibraries } from "./hosted-music";
import type { MusicArtist, MusicIndex, MusicTrack } from "./music-types";
import { searchText } from "./typo-search";

const category = "موسیقی هندی";
const identities: Record<string, string[]> = {
  "Arijit Singh": ["آرجیت سینگ", "آریجیت سینگ", "अरिजीत सिंह"],
  "Darshan Raval": ["دارشان راوال", "दर्शन रावल"],
  "Badshah": ["بادشاه", "बादशाह"],
  "Yohani": ["یوهانی"],
  "A.R. Rahman": ["آر رحمان", "ए आर रहमान"],
};

function catalogTrack(track: IndianTrack): MusicTrack {
  const id = indianTrackId(track);
  const art = indianArtwork(track);
  const sourcePages = track.sources.map(source => ({
    name: indianMusicSources[source].name, url: indianSourceHref(track, source),
  }));
  const artistName = track.artist || art?.artist || "هنرمند نامشخص";
  const credits = track.appleId ? artistName.split(/,\s+|\s+&\s+/u) : [artistName];
  const artists = credits.map(name => ({
    slug: name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, ""),
    name,
    sourceUrl: art?.sourceUrl || sourcePages[0].url,
    aliases: identities[name] ?? [],
  }));
  return {
    id, kind: "track", title: track.title, persianTitle: track.persianTitle,
    artist: artists[0], artists, coverUrl: art?.path ?? null,
    ...(art ? { coverCredit: { name: art.credit, url: art.sourceUrl } } : {}),
    sourceUrl: sourcePages[0].url, sourcePages,
    searchAliases: [...(track.aliases ?? []), "Indian music", "آهنگ هندی", ...(track.appleId ? [] : ["Bollywood", "हिंदी गाने"]), ...sourcePages.map(page => page.name)],
    description: art?.album || null, publishedAt: track.publishedAt ?? null, category,
    folder: { root: "Music", year: null, month: null, day: null },
    // This address resolves only an exact owner-supplied file in the existing
    // read-only library. The inventory marks an absent file unavailable.
    sources: [{
      provider: "melodify", kind: "stream", label: "SarvNema library",
      url: "https://sarvnema.ir/api/music/library/" + id + ".mp3",
      basePath: id + ".mp3",
    }],
  };
}

const tracks = indianMusic.filter(track => !track.catalog).map(catalogTrack);
const artistMap = new Map<string, MusicArtist>();
for (const track of tracks) {
  for (const artist of track.artists) {
    const existing = artistMap.get(artist.slug);
    if (existing) existing.trackIds.push(track.id);
    else artistMap.set(artist.slug, { ...artist, coverUrl: null, trackIds: [track.id], categories: [category] });
  }
}
export const indianCatalog: MusicIndex = {
  version: 1, source: "multi-source", updatedAt: indianMusicUpdatedAt,
  scanned: { musicPages: Object.keys(indianMusicSources).length, videoPages: 0, full: false },
  tracks, artists: [...artistMap.values()], categories: [category],
};

const imported = new WeakMap<MusicIndex, MusicIndex>();
export function includeIndianLibrary(index: MusicIndex) {
  let value = imported.get(index);
  if (!value) {
    value = combineMusicLibraries(index, indianCatalog);
    imported.set(index, value);
  }
  return value;
}

export function indianCatalogArtwork(id: string) {
  const entry = indianMusic.find(track => indianTrackId(track) === id);
  return entry ? indianArtwork(entry) : undefined;
}

/** Exact Indian title or artist queries can be answered from the small
 * catalogue while the full suggestion worker is loading its snapshot. */
export function indianQuickSuggestions(query: string, limit: number, includeArtists: boolean) {
  const key = searchText(query);
  if (key.length < 2) return;
  const exact = (values: (string | undefined)[]) => values.some(value => value && searchText(value) === key);
  const artists = indianCatalog.artists.filter(artist => exact([artist.name, artist.slug, ...(artist.aliases ?? [])]));
  const artistIds = new Set(artists.map(artist => artist.slug));
  const hits = indianCatalog.tracks.filter(track => track.artists.some(artist => artistIds.has(artist.slug)) ||
    exact([track.title, track.persianTitle, ...(track.searchAliases ?? [])]));
  if (!hits.length) return;
  return {
    corrections: [], matchedQuery: key, mode: "exact" as const,
    artists: artists.slice(0, includeArtists ? 4 : 0).map(artist => ({
      imdbCode: "artist:" + artist.slug, title: artist.name, href: "/music/artists/" + encodeURIComponent(artist.slug),
      type: "artist", exactMatch: true, year: null, posterUrl: artist.coverUrl, imdbRating: null, trackCount: artist.trackIds.length,
    })),
    items: hits.slice(0, limit).map(track => {
      const age = Date.now() - Date.parse(track.publishedAt ?? "");
      return {
        imdbCode: track.id, title: track.persianTitle || track.title,
        year: track.publishedAt ? Number(track.publishedAt.slice(0, 4)) : null,
        type: "Track", posterUrl: track.coverUrl, imdbRating: null, artists: track.artists.map(artist => artist.name),
        isFresh: age >= 0 && age <= 7 * 86400000,
      };
    }),
  };
}

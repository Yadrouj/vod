export type VodSubtitleLink = {
  label: string;
  url: string;
  language: string;
  format: string;
  size?: string | null;
  modified?: string | null;
  sourceProvider?: string | null;
  sourceBaseId?: string | null;
  sourceRelativePath?: string | null;
  sourceOriginalUrl?: string | null;
};

export type VodLink = {
  sourceHost?: string;
  label: string;
  url: string;
  size: string | null;
  group: string;
  quality: string | null;
  release: string | null;
  season?: number | null;
  episode?: number | null;
  fileName?: string | null;
  sourceUrl?: string | null;
  modified?: string | null;
  subtitleUrl?: string | null;
  verifiedAt?: string | null;
  subtitles?: VodSubtitleLink[];
  sourceProvider?: string | null;
  sourceBaseId?: string | null;
  sourceRelativePath?: string | null;
  sourceOriginalUrl?: string | null;
  mediaKind?: "video" | "stream" | "subtitle" | "archive" | "trailer" | "unknown" | null;
};

export type VodItem = {
  id: string;
  title: string;
  imdbCode: string;
  imdbUrl: string | null;
  type: string;
  year: number | null;
  imdbVotes: number | null;
  imdbRating: number | null;
  groups: string[];
  qualities: string[];
  links: VodLink[];
  genres?: string[];
  runtimeMinutes?: number | null;
  originalTitle?: string | null;
  endYear?: number | null;
  overview?: string | null;
  tagline?: string | null;
  countries?: string[];
  languages?: string[];
  posterUrl?: string | null;
  backdropUrl?: string | null;
  logoUrl?: string | null;
  tmdbId?: number | null;
  tmdbType?: "movie" | "tv" | null;
  tmdbPopularity?: number | null;
  releaseDate?: string | null;
  metascore?: number | null;
  certificate?: string | null;
  productionStage?: string | null;
  keywords?: string[];
  akas?: { text: string; country: string | null }[];
  imdbImages?: {
    image_id?: string;
    url: string;
    width?: number | null;
    height?: number | null;
    caption?: string | null;
  }[];
  imdbVideos?: {
    video_id?: string;
    name: string;
    runtime_seconds?: number | null;
    thumbnail_url?: string | null;
    playback_urls?: { url: string; quality?: string | null; mime_type?: string | null }[];
  }[];
  /** Reviewed publisher page and its matching embedded player. */
  publisherPlayer?: { provider: "nfb" | "aparat" | "archive"; embedUrl: string; sourceUrl: string; checkedAt: string; playbackStatus: "not-tested" };
  /** A public YouTube reference; playback availability can vary by territory. */
  youtubeVideos?: {
    videoId: string;
    title: string;
    channel: string;
    sourceUrl: string;
    thumbnailUrl: string;
    evidenceUrl?: string;
    checkedAt?: string;
    durationSeconds?: number;
    playbackStatus?: "not-tested" | "available" | "unavailable";
  }[];
  credits?: {
    category: string;
    name_id?: string;
    name_text: string;
    name_image_url?: string | null;
  }[];
  companies?: {
    company_id?: string;
    company_name: string;
    category: string;
  }[];
  source?: string | null;
  sourcePageUrl?: string | null;
  publisherName?: string | null;
  publisherSourceUrl?: string | null;
  persianYear?: number | null;
  apiFetchedAt?: string | null;
  seriesLinksExpandedAt?: string | null;
  seriesLinksExpanded?: boolean;
  sourceLinkFingerprint?: string | null;
  sourceDirectoryLinks?: VodLink[];
  movieshoSourceDirectories?: string[];
  movieshoPageUrl?: string | null;
  movieshoPostId?: number | null;
  movieshoPublishedAt?: string | null;
  movieshoModifiedAt?: string | null;
  persianTitle?: string | null;
  persianOverview?: string | null;
  persianDescription?: string | null;
  persianGenres?: string[];
  persianCountries?: string[];
  persianLanguages?: string[];
  movieshoImages?: {
    url: string;
    remoteUrl?: string | null;
    localUrl?: string | null;
    width?: number | null;
    height?: number | null;
    caption?: string | null;
  }[];
  f2myPageUrl?: string | null;
  f2myPostId?: number | null;
  f2myModifiedAt?: string | null;
  f2myExtraLinks?: VodLink[];
  /** Exact source pages used by the curated source synchronizer. */
  curatedSourcePages?: string[];
  /** Last modification date reported by a curated source page. */
  sourceUpdatedAt?: string | null;
  /** Last time SarvNema merged source data for this title. */
  catalogUpdatedAt?: string | null;
};

export type VodArchive = {
  sourceUrl: string;
  totalTitles: number;
  totalLinks: number;
  imdbMatchedTitles?: number;
  imdbMatchedRatings?: number;
  imageMatchedTitles?: number;
  imageProvider?: string;
  apiProvider?: string;
  apiMatchedTitles?: number;
  updatedAt?: string;
  curatedSourcesUpdatedAt?: string;
  items: VodItem[];
};

export type VodCard = {
  id: string;
  title: string;
  imdbCode: string;
  type: string;
  year: number | null;
  imdbVotes: number | null;
  imdbRating: number | null;
  genres: string[];
  countries: string[];
  languages: string[];
  posterUrl: string | null;
  backdropUrl: string | null;
  runtimeMinutes: number | null;
  overview: string | null;
  qualities: string[];
  groups: string[];
  linksCount: number;
  /** Full-release sources only, when supplied by the index builder. */
  fullLengthLinksCount?: number;
  source?: string | null;
  sourcePageUrl?: string | null;
  /** Latest timestamp received from a curated source page. */
  sourceUpdatedAt?: string | null;
  /** Last time SarvNema merged curated source data into this title. */
  catalogUpdatedAt?: string | null;
  persianTitle?: string | null;
  persianOverview?: string | null;
  persianGenres?: string[];
  persianCountries?: string[];
  persianLanguages?: string[];
};

export type VodHomeSection = {
  id: string;
  title: string;
  subtitle: string;
  total: number;
  items: VodCard[];
};

export type VodCatalogIndex = {
  sourceUrl: string;
  totalTitles: number;
  totalLinks: number;
  generatedAt: string;
  updatedAt?: string;
  curatedSourcesUpdatedAt?: string;
  filters: {
    genres: string[];
    countries: string[];
    languages: string[];
    years: string[];
    qualities: string[];
    groups: string[];
  };
  sections: VodHomeSection[];
  items: VodCard[];
};

export type VodPerson = {
  id: string;
  name: string;
  imageUrl: string | null;
  categories: string[];
  items: VodCard[];
};

export type VodPeopleIndex = {
  generatedAt: string;
  totalPeople: number;
  people: Record<string, VodPerson>;
};

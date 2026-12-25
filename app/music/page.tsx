import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { BrandLogo } from "@/components/brand-logo";
import { AppsLink } from "@/components/apps-link";
import { LandingSeoContent } from "@/components/landing-seo-content";
import { MusicArtistCard } from "@/components/music-artist-card";
import { MusicArtistPlaylist } from "@/components/music-artist-playlist";
import { MusicCard } from "@/components/music-card";
import { MusicHorizontalRail } from "@/components/music-horizontal-rail";
import { IndianMusicDirectory, IndianMusicMatches, IndianMusicShelf } from "@/components/indian-music-shelf";
import { isIndianMusicSource, searchIndianMusic } from "@/lib/indian-music";
import { SearchActions } from "@/components/search-actions";
import { MusicLandingHero, type MusicArchiveStats, type MusicHeroTrack } from "@/components/music-landing-hero";
import { YaldaMusicFeature } from "@/components/yalda-playlist-link";
import { PersonalListenLauncher } from "@/components/personal-listen-launcher";
import { PublicPartyRooms } from "@/components/public-party-rooms";
import { StructuredData } from "@/components/structured-data";
import { MUSIC_LANDING_SEO, landingJsonLd } from "@/lib/landing-seo";
import { artistTrackCount, loadMusicIndex, loadMusicLandingIndex, normalizeMusicTrack, searchMusic, selectMusicShelfTracks } from "@/lib/music";
import { getLocale } from "@/lib/server-locale";
import { titleMetadata } from "@/lib/seo";
import { LandingPulse } from "@/components/landing-pulse";
import { exactMusicArtist, matchingMusicArtists } from "@/lib/music-search-ranking";
import styles from "@/components/music-refresh.module.css";
import { MoodCollectionsPreview } from "@/components/mood-collections-preview";
import { loadMoodPlaylists } from "@/lib/mood-playlists";
import { MusicCategoryNav } from "@/components/music-category-nav";
import { ListeningRoom } from "@/components/listening-room";
import { WinterCollections } from "@/components/winter-collections";
import { EditionFeature } from "@/components/edition-feature";
import { compareLibraryArrivals, selectLibraryArrivals } from "@/lib/music-library-merge";
import { mirroredImageUrl } from "@/lib/image-url";
import {requestedMusic,selectedPublisherTracks,publisherMusicCollections} from '@/lib/musicdel-selections';
import {FeaturedListening} from '@/components/featured-listening';
import { createMusicLandingSelection } from '@/lib/music-landing-selection';
import { newUploadedMusic } from '@/lib/uploaded-music';

const REMIX_CATEGORY = "\u0631\u06cc\u0645\u06cc\u06a9\u0633";
const REMIX_DESCRIPTION = "\u0631\u06cc\u0645\u06cc\u06a9\u0633\u200c\u0647\u0627\u06cc \u0634\u0627\u062f\u060c \u067e\u0627\u062f\u06a9\u0633\u062a \u0648 \u0627\u0646\u062a\u062e\u0627\u0628\u200c\u0647\u0627\u06cc \u062a\u0627\u0632\u0647";

const MUSIC_SHELF_SIZE = 12;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const revalidate = 300;

export const metadata: Metadata = titleMetadata({
  title: MUSIC_LANDING_SEO.metaTitle,
  description: MUSIC_LANDING_SEO.description,
  pathname: "/music",
  keywords: MUSIC_LANDING_SEO.keywords,
});

export default async function MusicPage({ searchParams }: Props) {
  const params = await searchParams;
  const { hasFilter, kind, q, album, category, year, fresh, libraryOnly } = musicFilters(params);
  if (asText(params.indian) === "1") {
    const locale = await getLocale();
    const requestedSource = asText(params.source);
    const source = isIndianMusicSource(requestedSource) ? requestedSource : undefined;
    return <main className={`shell music-page music-spotify-page ${styles.page}`} dir={locale === "fa" ? "rtl" : "ltr"}>
      <section className="music-landing-shell"><div className="wrap"><MusicHeader locale={locale}/></div></section>
      <section className="wrap music-content music-landing-content">
        <IndianMusicDirectory key={JSON.stringify([q, source])} locale={locale} query={q.slice(0, 160)} source={source}/>
      </section>
    </main>;
  }
  if (hasFilter) {
    const locale = await getLocale();
    const sourceTracks = q.trim() && (kind === "all" || kind === "track") && !album && !category && !year && !fresh && !libraryOnly
      ? searchIndianMusic(q).filter(track => track.sources.length > 0) : [];
    return <main className={`shell music-page music-spotify-page ${styles.page}`} dir="rtl">
      <section className="music-landing-shell"><div className="wrap">
        <MusicHeader locale={locale}/>
        <MusicLandingHero tracks={[]} initialQuery={q} initialKind={kind} iranian={false}/>
      </div></section>
      <section className="wrap music-content music-landing-content">
        <SearchActions locale={locale} query={q} kind="music" />
        <IndianMusicMatches locale={locale} tracks={sourceTracks} query={q}/>
        <Suspense key={JSON.stringify(params)} fallback={<p role="status">در حال پیدا کردن موسیقی…</p>}><FilteredMusic params={params} hasSourceMatches={sourceTracks.length > 0}/></Suspense>
      </section>
    </main>;
  }
  const [locale, index] = await Promise.all([getLocale(), loadMusicLandingIndex()]);
  return <MusicLanding locale={locale} index={index} />;
}

type LandingIndex = Awaited<ReturnType<typeof loadMusicLandingIndex>>;
type Shelves = ReturnType<typeof buildMusicShelves>;
const shelfCache = new WeakMap<LandingIndex, { expires: number; value: Shelves }>();

// Public selections are shared only within one catalog snapshot. The time
// bound also lets daily picks and recent uploads rotate without a file write.
function musicShelves(index: LandingIndex) {
  const cached = shelfCache.get(index);
  if (cached && cached.expires > Date.now()) return cached.value;
  const value = buildMusicShelves(index);
  shelfCache.set(index, { expires: Date.now() + 60_000, value });
  return value;
}

function buildMusicShelves(index: LandingIndex) {
  const shelfTracks = index.tracks;
  const compactArchiveStats = "archiveStats" in index && isMusicArchiveStats(index.archiveStats) ? index.archiveStats : null;
  const archiveStats: MusicArchiveStats | undefined = compactArchiveStats ?? {
    tracks: index.tracks.filter((track) => track.kind === "track").length,
    artists: new Set(index.tracks.flatMap((track) => normalizeMusicTrack(track).artists.map((artist) => artist.slug))).size,
    videos: index.tracks.filter((track) => track.kind === "video").length,
  };
  const featuredArtists = pickFeaturedArtists(index.artists, 12);
  const selection = createMusicLandingSelection();
  // Reserve new owner-supplied recordings for the arrivals shelf, not another
  // section. Their arrival date must not invent an original release date.
  const uploadedArrivals = selection.take(newUploadedMusic(), MUSIC_SHELF_SIZE);
  // One owner per recording across the whole landing, including the hero's
  // slides and requested performances. Full category pages remain unfiltered.
  const featuredTracks = selection.take(requestedMusic, requestedMusic.length);
  const featuredVoices=new Set(['محسن یگانه','معین','هایده','مهستی','بهنام بانی','ابی','داریوش','شادمهر عقیلی','رضا بهرام','همایون شجریان','آرون افشار','سوسن','حمیرا','اشوان']);
  const iranianTracks = shelfTracks.filter(track=>track.kind==='track' && track.coverUrl && featuredVoices.has(track.artist.name));
  const heroTracks: MusicHeroTrack[] = selection.take([
    ...selectMusicShelfTracks(iranianTracks, 24),
    ...selectMusicShelfTracks(shelfTracks, 24),
  ], 8)
    .map((track) => ({
      id: track.id,
      title: track.title,
      persianTitle: track.persianTitle,
      coverUrl: track.coverUrl,
      kind: track.kind,
      artists: track.artists.map((artist) => ({ name: artist.name })),
    }));
  const publisherTracks = selection.take(selectedPublisherTracks, MUSIC_SHELF_SIZE, selectMusicShelfTracks);
  const libraryArrivals = selection.take(shelfTracks.filter(track => track.sources.some(source =>
    source.provider === 'melodify' || source.provider === 'sarvnema-hosted')), MUSIC_SHELF_SIZE, selectLibraryArrivals);
  // Weekly, annual and latest releases used to repeat the same twelve songs.
  // Keep a single fresh rail; date filters are still available via the links.
  const recentTracks = [...uploadedArrivals, ...selection.take(shelfTracks.filter(track => track.kind === 'track'), MUSIC_SHELF_SIZE - uploadedArrivals.length, selectMusicShelfTracks)];
  const remixes = selection.take(shelfTracks.filter(track => track.category === REMIX_CATEGORY), MUSIC_SHELF_SIZE, selectMusicShelfTracks);
  const classics = selection.take(shelfTracks.filter(track => track.category === 'موسیقی قدیمی فارسی'), MUSIC_SHELF_SIZE, selectMusicShelfTracks);
  const recentVideos = selection.take(shelfTracks.filter(track => track.kind === 'video'), MUSIC_SHELF_SIZE, selectMusicShelfTracks);
  const foreign = selection.take(shelfTracks.filter(track => track.category === 'موسیقی خارجی'), MUSIC_SHELF_SIZE, selectMusicShelfTracks);
  const discovery = [
    { href: "/music?added=library", label: "تازه‌های آرشیو", description: "آهنگ‌های اضافه‌شده با دسته‌بندی‌های واقعی", coverUrl: libraryArrivals[0]?.coverUrl ?? null },
    { href: `/music?category=${encodeURIComponent(REMIX_CATEGORY)}`, label: REMIX_CATEGORY, description: REMIX_DESCRIPTION, coverUrl: remixes[0]?.coverUrl ?? null },
    { href: "/music/collections", label: "پلی‌لیست‌های حال‌وهوا", description: "سفر، تمرکز، ورزش و خاطره‌ها", coverUrl: heroTracks[0]?.coverUrl ?? null },
    { href: "/music?kind=video", label: "موزیک‌ویدیو", description: "تصویر، صدا و اجرای زنده", coverUrl: recentVideos[0]?.coverUrl ?? null },
    { href: "/music?category=%D9%85%D9%88%D8%B3%DB%8C%D9%82%DB%8C%20%D9%82%D8%AF%DB%8C%D9%85%DB%8C%20%D9%81%D8%A7%D8%B1%D8%B3%DB%8C", label: "خاطره‌ها", description: "گلچین موسیقی قدیمی فارسی", coverUrl: classics[0]?.coverUrl ?? null },
    { href: `/music?category=${encodeURIComponent("موسیقی خارجی")}`, label: "گلچین خارجی", description: "راک، متال، جاز، پاپ و کشف‌های تازه", coverUrl: foreign[0]?.coverUrl ?? null },
  ];

  return { archiveStats, featuredArtists, heroTracks, recentTracks, featuredTracks, publisherTracks, libraryArrivals, discovery, recentVideos };
}

function MusicLanding({ index, locale }: { index: LandingIndex; locale: Awaited<ReturnType<typeof getLocale>> }) {
  const { archiveStats, featuredArtists, heroTracks, recentTracks, featuredTracks, publisherTracks, libraryArrivals, discovery, recentVideos } = musicShelves(index);
  return (
    <main className={`shell music-page music-spotify-page ${styles.page}`} dir="rtl">
      <StructuredData data={landingJsonLd(MUSIC_LANDING_SEO, "/music")} />
      <section className="music-landing-shell">
        <div className="wrap">
          <MusicHeader locale={locale}/>
          <MusicLandingHero tracks={heroTracks} archiveStats={archiveStats} iranian />
          <SearchActions locale={locale} kind="music" />
          <LandingPulse initial={{ version: index.updatedAt, updatedAt: Date.parse(index.updatedAt) > 0 ? index.updatedAt : null, recentCount: 0 }} locale={locale} endpoint="/api/music/pulse" updatesHref="/music?fresh=week" />
        </div>
      </section>

      <section className="wrap music-content music-landing-content">
        <YaldaMusicFeature locale={locale} />
        <WinterCollections locale={locale} />
        <Suspense fallback={null}><EditionFeature/></Suspense>
        <ListeningRoom/>
        <MusicShelf eyebrow="منتخب تازه‌های آرشیو" title="تازه‌های موسیقی" tracks={recentTracks} viewAll="/music?kind=track" />
        <FeaturedListening tracks={featuredTracks}/>
        <IndianMusicShelf locale={locale} />
        <MusicShelf eyebrow="ترکی · ریمیکس" title="از ناشرها" tracks={publisherTracks} viewAll={'/music/collections/'+publisherMusicCollections[0].id} />
            <MusicShelf eyebrow="اضافه‌شده به سرونما · دسته‌بندی با تگ‌ها" title="تازه‌های آرشیو" tracks={libraryArrivals} viewAll="/music?added=library" />
            <PublicPartyRooms mode="listen" locale={locale} />
            <Suspense fallback={null}><OptionalMoods/></Suspense>
            <nav className="music-discovery-grid" aria-label="میان‌برهای موسیقی">
              {discovery.map((item, itemIndex) => (
                <Link href={item.href} className={`music-discovery-card music-discovery-card-${itemIndex + 1}`} key={item.href}>
                  <span className="music-discovery-art" aria-hidden="true">
                    {item.coverUrl && <Image src={mirroredImageUrl(item.coverUrl)} alt="" fill unoptimized loading="lazy" style={{ objectFit: "cover" }} />}
                  </span>
                  <i>0{itemIndex + 1}</i>
                  <strong>{item.label}</strong>
                  <small>{item.description}</small>
                  <b>←</b>
                </Link>
              ))}
            </nav>
            {recentVideos.length > 0 && <MusicShelf eyebrow="تصویر و صدا" title="موزیک‌ویدیوهای تازه" tracks={recentVideos} viewAll="/music?kind=video" />}
        <div className="music-section-head music-artist-heading">
          <div><p>خواننده‌ها</p><h2>صفحهٔ اختصاصی هنرمندان</h2></div>
          <Link className="music-view-all" href="/music/artists">نمایش همه <span>←</span></Link>
        </div>
        <MusicHorizontalRail className="music-artist-card-list" label="خواننده‌های منتخب">
          {featuredArtists.map((artist) => (
            <MusicArtistCard artist={artist} key={artist.slug} />
          ))}
        </MusicHorizontalRail>
        <LandingSeoContent content={MUSIC_LANDING_SEO} />
        <MusicCategoryNav categories={index.categories} categoryCounts={index.categoryCounts} libraryCategoryCounts={index.libraryCategoryCounts} />
      </section>
    </main>
  );
}

type MusicParams = Awaited<Props["searchParams"]>;

function musicFilters(params: MusicParams) {
  const category = asText(params.category);
  const q = asText(params.q);
  const kind = asText(params.kind) || "all";
  const album = asText(params.album);
  const fresh = asText(params.fresh);
  const libraryOnly = asText(params.added) === "library";
  const year = Number(asText(params.year)) || null;
  const filterLabel = q || category || (libraryOnly ? "تازه‌های آرشیو" : "") || (fresh === "week" ? "تازه‌های این هفته" : "") || (year ? String(year) : "") || kind;
  const hasFilter = Boolean(q || album || category || kind !== "all" || year || fresh || libraryOnly);
  return { category, q, kind, album, fresh, libraryOnly, year, filterLabel, hasFilter };
}

function MusicHeader({locale}: {locale: Awaited<ReturnType<typeof getLocale>>}) {
  return <header className="topbar music-landing-topbar">
            <BrandLogo locale={locale} compact />
            <div className="topbar-actions">
              <AppsLink locale={locale} />
              <PersonalListenLauncher />
              <Link className="pill" href="/">خانه</Link>
              <Link className="pill active" href="/music">موسیقی</Link>
            </div>
          </header>;
}

async function FilteredMusic({params, hasSourceMatches = false}: {params: MusicParams; hasSourceMatches?: boolean}) {
  const { category, q, kind, album, fresh, libraryOnly, year, filterLabel } = musicFilters(params);
  const index = await loadMusicIndex();
  const allMatches = (album ? index.tracks.filter(track=>track.album?.id===album).map(normalizeMusicTrack) : searchMusic(index, q, kind, category))
      .filter((track) => !year || trackPublishedYear(track) === year)
      .filter((track) => fresh !== "week" || isMusicReleasedThisWeek(track))
      .filter((track) => !libraryOnly || track.sources.some(source => source.provider === "melodify" || source.provider === "sarvnema-hosted"));
  if (libraryOnly) allMatches.sort(compareLibraryArrivals);
  const pageCount = Math.max(1, Math.ceil(allMatches.length / 80));
  const requestedPage = Number(asText(params.page));
  const page = Number.isFinite(requestedPage) ? Math.min(pageCount, Math.max(1, Math.floor(requestedPage) || 1)) : 1;
  const pageHref = (value: number) => {
    const search = new URLSearchParams();
    for (const [key, val] of Object.entries(params)) if (key !== "page" && asText(val)) search.set(key, asText(val));
    search.set("page", String(value));
    return `/music?${search}`;
  };
  const tracks = allMatches.slice((page - 1) * 80, page * 80);
  const exactArtist=q ? exactMusicArtist(index.artists,q) : undefined;
  const matchingArtists = exactArtist ? [exactArtist] : q ? matchingMusicArtists(index.artists,q).slice(0,12) : [];
  return <>
    <details className={styles.filterPanel}><summary>تغییر دسته‌بندی</summary>
      <MusicCategoryNav categories={index.categories} categoryCounts={index.categoryCounts} libraryCategoryCounts={index.libraryCategoryCounts} activeCategory={category} libraryOnly={libraryOnly}/>
    </details>
            {matchingArtists.length > 0 && <section><h2>خواننده‌ها</h2><MusicHorizontalRail label="خواننده‌های مرتبط">{matchingArtists.map(artist => <MusicArtistCard key={artist.slug} artist={artist} />)}</MusicHorizontalRail></section>}
            <div className="music-section-head music-search-results-head">
              <div><p>{album ? 'آلبوم' : 'نتایج جست‌وجو'}</p><h2>{album ? tracks[0]?.album?.title || 'آلبوم پیدا نشد' : `${allMatches.length.toLocaleString('fa-IR')} نتیجه برای «${filterLabel}»`}</h2></div>
              <span>{index.tracks.length.toLocaleString("fa-IR")} عنوان در آرشیو</span>
            </div>
            {album && tracks.length
              ? <MusicArtistPlaylist key={album} artistName={tracks[0].album?.title ?? "آلبوم"} tracks={tracks} />
              : <div className="music-grid">{tracks.map((track, trackIndex) => <MusicCard key={track.id} track={track} priority={trackIndex < 8} />)}</div>}
            {pageCount > 1 && <nav className={styles.tools} aria-label="صفحه‌بندی آهنگ‌ها">
              {page > 1 && <Link href={pageHref(page - 1)}>← قبلی</Link>}
              <span>صفحهٔ {page.toLocaleString("fa-IR")} از {pageCount.toLocaleString("fa-IR")}</span>
              {page < pageCount && <Link href={pageHref(page + 1)}>بعدی →</Link>}
            </nav>}
            {!tracks.length && <div className="music-empty">{hasSourceMatches ? "نتایج منابع موسیقی هند در بالا نمایش داده شده‌اند." : "هنوز چیزی برای این جست‌وجو پیدا نشد؛ نام انگلیسی یا فارسی خواننده را امتحان کن."}</div>}
  </>;
}

function MusicShelf({ eyebrow, title, tracks, viewAll, preload = false }: { eyebrow: string; title: string; tracks: Awaited<ReturnType<typeof loadMusicIndex>>["tracks"]; viewAll: string; preload?: boolean }) {
  if (!tracks.length) return null;
  return (
    <section className="music-shelf">
      <div className="music-section-head">
        <div><p>{eyebrow}</p><h2>{title}</h2></div>
        <Link className="music-view-all" href={viewAll}>نمایش همه <span>←</span></Link>
      </div>
      <MusicHorizontalRail className="music-shelf-list" label={title}>{tracks.map((track, index) => <MusicCard key={track.id} track={track} priority={preload && index < 3} />)}</MusicHorizontalRail>
    </section>
  );
}

async function OptionalMoods() {
  const index = await loadMoodPlaylists().catch(() => null);
  const regional=index?.playlists.filter(p=>p.selection==='regional-publisher');
  return regional?.length ? <MoodCollectionsPreview playlists={regional}/> : null;
}

function asText(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function trackPublishedYear(track: { publishedAt: string | null }) {
  return Number(track.publishedAt?.match(/\b(19|20)\d{2}\b/)?.[0] ?? 0);
}

function isMusicReleasedThisWeek(track: { publishedAt: string | null; folder: { year: string | null; month: string | null; day: string | null } }) {
  const folderDate = [track.folder.year, track.folder.month, track.folder.day].filter(Boolean).join("-");
  const timestamp = Date.parse(track.publishedAt || folderDate);
  const age = Date.now() - timestamp;
  return Number.isFinite(timestamp) && age >= 0 && age <= 7 * 24 * 60 * 60 * 1_000;
}

function pickFeaturedArtists<T extends { slug: string; trackIds: string[]; trackCount?: number; profileImageUrl?: string | null; coverUrl: string | null }>(artists: T[], limit: number) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date());
  const pool = artists
    .filter((artist) => artistTrackCount(artist) > 1)
    .sort((left, right) => (
      Number(Boolean(right.profileImageUrl || right.coverUrl)) - Number(Boolean(left.profileImageUrl || left.coverUrl))
      || artistTrackCount(right) - artistTrackCount(left)
    ))
    .slice(0, Math.max(limit * 5, 70));

  return pool
    .map((artist) => ({ artist, score: hashArtist(`${day}:${artist.slug}`) }))
    .sort((left, right) => left.score - right.score)
    .slice(0, limit)
    .map(({ artist }) => artist);
}

function hashArtist(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function isMusicArchiveStats(value: unknown): value is MusicArchiveStats {
  if (!value || typeof value !== "object") return false;
  const stats = value as Record<string, unknown>;
  return [stats.tracks, stats.artists, stats.videos].every((item) => typeof item === "number" && Number.isFinite(item));
}

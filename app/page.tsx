import type { Metadata } from "next";
import Link from "next/link";
import { AiSearchPanel } from "@/components/ai-search-panel";
import { CountryDiscovery } from "@/components/country-discovery";
import { FilmLandingHero } from "@/components/cinema-landing-hero";
import { FocusRail } from "@/components/focus-rail";
import { GradientMenu, type MegaMenuItem } from "@/components/gradient-menu";
import { LandingSeoContent } from "@/components/landing-seo-content";
import { NewsRail } from "@/components/news-rail";
import { MagazineRail } from '@/components/magazine-rail';
import { MusicRail } from "@/components/music-rail";
import { LandingPulse } from "@/components/landing-pulse";
import { landingPulse } from "@/lib/landing-pulse";
import landingStyles from "@/components/landing-refresh.module.css";
import { PeopleRail } from "@/components/people-rail";
import { PosterRail } from "@/components/poster-rail";
import { ReleaseUpdatesRail } from "@/components/release-updates-rail";
import { StructuredData } from "@/components/structured-data";
import { WideRail as WideRailComponent } from "@/components/wide-rail";
import { PublicPartyRooms } from "@/components/public-party-rooms";
import { aiSearch } from "@/lib/ai-search";
import { getDictionary, type Locale } from "@/lib/i18n";
import { loadVodNews } from "@/lib/news";
import { loadReleaseUpdates, selectFreshReleaseUpdates, type ReleaseUpdate } from "@/lib/release-updates";
import { getLocale } from "@/lib/server-locale";
import { loadTopPeople } from "@/lib/top-people";
import { loadMusicHomeIndex } from "@/lib/music";
import { FILM_LANDING_SEO, landingJsonLd } from "@/lib/landing-seo";
import { titleMetadata } from "@/lib/seo";
import { loadVodHomeIndex, loadVodIndex, selectVodSection } from "@/lib/vod-index";
import { categoryCounts, categoryCardBuckets } from "@/lib/category-counts";
import { weeklyDiscovery, recentlyUpdatedTitles } from "@/lib/home-discovery";
import {analyticsEnabled, productAnalytics} from "@/lib/product-analytics-store";
import { Suspense } from "react";
import { LandingEntry } from "@/components/landing-entry";
import { loadImdbTrending, loadHeroArtwork } from "@/lib/imdb-trending";
import { rankDiscovery } from "@/lib/discovery-ranking";
import { loadAudienceSignals } from "@/lib/discovery-feedback";
import { heroBackdropUrl, isHeroReady } from "@/lib/hero-art";
import type { VodCard, VodHomeSection } from "@/lib/types";

type HomeRailSection = VodHomeSection & {
  href?: string;
};

const HOME_DATA_TTL_MS = 30_000;
type HomePageData = Awaited<ReturnType<typeof computeHomePageData>>;
const homePageDataCache = new Map<Locale, { expiresAt: number; promise: Promise<HomePageData> }>();

export const revalidate = 300;

export const metadata: Metadata = titleMetadata({
  title: FILM_LANDING_SEO.metaTitle,
  description: FILM_LANDING_SEO.description,
  pathname: "/",
  keywords: FILM_LANDING_SEO.keywords,
});

export default async function HomePage() {
  const locale = await getLocale();
  return <main className={`shell film-spotify-page ${landingStyles.landing}`} data-media-theme="cinema">
    <LandingEntry locale={locale}/>
    <Suspense fallback={<div className={landingStyles.placeholder} aria-busy="true" aria-label={locale === "fa" ? "در حال دریافت پیشنهادها" : "Loading recommendations"}/> }><HomeShelves locale={locale}/></Suspense>
  </main>;
}

async function HomeShelves({locale}:{locale:Locale}) {
  const t = getDictionary(locale);
  const {
    index,
    updates,
    pulse,
    newEpisodes,
    heroBanners,
    midBanners,
    initialAiResults,
    landingRails,
    megaSections,
    wideItems,
    weeklyTitles, viewedTitles, freshRailOrder,
    weeklyBasis,
    updatedTitles,
  } = await buildHomePageData(locale);

  const aiPrompt = t.home.aiPrompt;
  // The first rails are intentional anchors, not part of the daily rotation:
  // a visitor sees releases, their own activity, then the core film and
  // series shelves. Everything after that can keep a fresh daily rhythm.
  const freshRailIds = freshRailOrder;
  const freshLandingRails = freshRailIds.map((id) => landingRails.find((section) => section.id === id)).filter((section): section is HomeRailSection => Boolean(section));
  const anchorRailIds = ["films-2026", "best-movies", "best-series", "latest-animation", "recent-trailers"];
  const primaryLandingRails = anchorRailIds
    .map((id) => landingRails.find((section) => section.id === id))
    .filter((section): section is HomeRailSection => Boolean(section));
  const remainingLandingRails = landingRails.filter((section) => section.id !== "kids" && !anchorRailIds.includes(section.id) && !freshRailIds.includes(section.id));

  return (
    <>
      <h1 className="sr-only">{locale === 'fa' ? 'سرونما؛ موتور جستجوی فیلم، سریال و موسیقی' : 'SarvNema — film, series and music search'}</h1>
      <StructuredData data={landingJsonLd(FILM_LANDING_SEO, "/")} />
      <section className="film-landing-shell">
        <GradientMenu
          activity
          totalTitles={index.totalTitles}
          locale={locale}
          menuSections={megaSections}
        />
        <FilmLandingHero items={heroBanners} locale={locale} />
        <div className="wrap">
          <LandingPulse initial={pulse} locale={locale} />
        </div>
      </section>

      <section className="home-stack wrap film-landing-content">
        {viewedTitles.length>0 && <HomeRail section={makeSection("viewed-here",locale==="fa"?"پربازدیدهای این هفته در سرونما":"Most viewed on SarvNema",locale==="fa"?"براساس بازدید صفحهٔ آثار در هفت روز اخیر.":"Based on title page views over the last seven days.",viewedTitles,"/browse")} locale={locale}/>}
        {weeklyTitles.length > 0 && <section id="popular-imdb" data-weekly-basis={weeklyBasis}><HomeRail section={makeSection("imdb-weekly", locale === "fa" ? (weeklyBasis === "imdb" ? "محبوب‌های امروز IMDb در سرونما" : weeklyBasis === "catalog-week" ? "پیشنهادهای این هفته" : "پیشنهادهایی برای دیدن") : "This week's watchlist", locale === "fa" ? (weeklyBasis === "imdb" ? "از تازه‌ترین جدول محبوبیت IMDb؛ با لینک صفحهٔ خود اثر در سرونما." : "انتخاب از آرشیو به‌روزشده، با توجه به امتیاز و تعداد رأی IMDb؛ نه جدول زندهٔ محبوبیت.") : "Available catalogue picks using IMDb ratings and vote counts. Not a live chart unless indicated.", weeklyTitles, "/browse?minScore=7")} locale={locale} /></section>}
        {updatedTitles.length > 0 && <HomeRail section={makeSection("recently-updated", locale === "fa" ? "تازه به‌روزشده در آرشیو" : "Recently updated", locale === "fa" ? "به ترتیب آخرین تغییر ثبت‌شدهٔ منابع؛ تاریخ به‌روزرسانی با سال انتشار اثر متفاوت است." : "Ordered by actual source/catalog update time, not release year.", updatedTitles, "/updates")} locale={locale} />}
        {freshLandingRails.map((section) => <HomeRail key={section.id} section={localizeSection(section, locale)} locale={locale} />)}
        <ReleaseUpdatesRail items={newEpisodes} variant="episodes" locale={locale} generatedAt={updates.generatedAt} asOf={updates.asOf} />
        <ReleaseUpdatesRail items={updates.items} locale={locale} generatedAt={updates.generatedAt} asOf={updates.asOf} />
        <CountryDiscovery locale={locale} />
        {primaryLandingRails.map((section) => (
          <HomeRail key={section.id} section={localizeSection(section, locale)} locale={locale} />
        ))}
        <FocusRail items={midBanners} locale={locale} />
        <WideRailComponent items={wideItems} locale={locale} />
        <Suspense fallback={null}><OptionalShelf kind="music" locale={locale}/></Suspense>
        <PublicPartyRooms mode="watch" locale={locale} />
        <AiSearchPanel locale={locale} initialQuery={aiPrompt} initialResults={initialAiResults} />
        {remainingLandingRails.map((section) => (
          <HomeRail key={section.id} section={localizeSection(section, locale)} locale={locale} />
        ))}
        <Suspense fallback={null}><OptionalShelf kind="people" locale={locale}/></Suspense>
        <LandingSeoContent content={FILM_LANDING_SEO} />
        <Suspense fallback={null}><OptionalShelf kind="news" locale={locale}/></Suspense>
        <Suspense fallback={null}><MagazineRail locale={locale} /></Suspense>
      </section>
    </>
  );
}

async function OptionalShelf({kind,locale}:{kind:"music"|"news"|"people";locale:Locale}) {
  if(kind==="news") {
    const news=await loadVodNews().catch(()=>null);
    return news && <NewsRail items={news.items} daily={news.daily} locale={locale}/>;
  }
  if(kind==="music") {
    const music=await loadMusicHomeIndex().catch(()=>null);
    return music && <MusicRail tracks={music.tracks} locale={locale}/>;
  }
  const people=await loadTopPeople().catch(()=>null);
  return people && <PeopleRail people={people.people} locale={locale}/>;
}

async function buildHomePageData(locale: Locale) {
  const now = Date.now();
  const cached = homePageDataCache.get(locale);
  if (cached && cached.expiresAt > now) return cached.promise;

  const promise = computeHomePageData(locale);
  homePageDataCache.set(locale, { expiresAt: now + HOME_DATA_TTL_MS, promise });
  try {
    return await promise;
  } catch (error) {
    if (homePageDataCache.get(locale)?.promise === promise) homePageDataCache.delete(locale);
    throw error;
  }
}

async function computeHomePageData(locale: Locale) {
  const [index, rawUpdates, trending, audience, artwork, catalog] = await Promise.all([
    loadVodHomeIndex(),
    loadReleaseUpdates(),
    loadImdbTrending(100),
    loadAudienceSignals(),
    loadHeroArtwork(),
    loadVodIndex(),
  ]);
  const verifiedUpdates = selectFreshReleaseUpdates(rawUpdates.items);
  const newEpisodes = prioritizeReleaseUpdates(verifiedUpdates.filter((item) => item.status === "available" && item.kind === "episode" && item.changeType === "new-episode"));
  const episodeIds = new Set(newEpisodes.map((item) => item.imdbCode));
  const updates = { ...rawUpdates, items: prioritizeReleaseUpdates(verifiedUpdates.filter((item) => !episodeIds.has(item.imdbCode))), asOf: Date.now() };
  const t = getDictionary(locale);
  const seen = new Set<string>();
  const signals = { trends: trending, audience };
  const weekly = weeklyDiscovery(catalog.items.filter(isLandingReady), trending);
  let views=new Map<string,number>();
  try{if(analyticsEnabled()) views=productAnalytics().titleViews();}catch{/* Analytics is optional. */}
  const viewedTitles=catalog.items.filter(i=>views.has(i.imdbCode)&&i.linksCount>0&&isLandingReady(i)&&(i.posterUrl||i.backdropUrl))
    .sort((a,b)=>views.get(b.imdbCode)!-views.get(a.imdbCode)! || a.imdbCode.localeCompare(b.imdbCode)).slice(0,12);
  const firstRows=new Set(viewedTitles.map(i=>i.imdbCode));
  const weeklyTitles=weekly.items.filter(i=>!firstRows.has(i.imdbCode));
  weeklyTitles.forEach(i=>firstRows.add(i.imdbCode));
  const updatedTitles=recentlyUpdatedTitles(catalog.items,Date.now(),48).filter(i=>!firstRows.has(i.imdbCode)).slice(0,18);
  const discovery = rankDiscovery([...weeklyTitles, ...updatedTitles, ...trending.filter(item => item.popularity.current)].filter(isLandingReady), signals, 80);
  const trendMap = new Map(trending.map(item => [item.imdbCode, item.popularity]));
  // The lead frame is deliberately separate from personalised discovery: it
  // follows the rank order in IMDb's MOVIEmeter and TVmeter charts. This keeps
  // an all-time high rating from displacing what people are actually watching.
  const heroPool = trending.filter(item => item.popularity.current && isLandingReady(item) && isHeroReady(item));
  // Even during an IMDb outage the full-width desktop hero must not silently
  // revert to soft posters. Verified artwork does not imply a current chart rank.
  const fallbackHero = uniqueCards([
    ...weeklyTitles, ...updatedTitles,
    ...rankDiscovery(index.items.filter(item => isLandingReady(item) && artwork[item.imdbCode]), signals, 8),
  ]).filter(item => isLandingReady(item) && artwork[item.imdbCode])
    .map(item => ({ ...item, heroArt: artwork[item.imdbCode] }));
  const heroBanners = takeFreshHeroVisual(heroPool.length ? heroPool : fallbackHero, seen, 8)
    .map(item => ({ ...item, popularity: trendMap.get(item.imdbCode) }));
  heroBanners.forEach((item) => seen.add(item.imdbCode));
  const midBanners = takeFreshVisual([
    ...(index.sections.find((section) => section.id === "latest-animation")?.items ?? []).slice(0, 5),
    ...(index.sections.find((section) => section.id === "top-imdb")?.items ?? []).slice(5, 11),
    ...(index.sections.find((section) => section.id === "animation")?.items ?? []).slice(0, 4),
  ], seen, 10);
  const aiPrompt = t.home.aiPrompt;
  const initialAiResults = aiSearch(index.items, aiPrompt, 30)
    .filter(({ item }) => isLandingReady(item))
    .filter(({ item }) => !seen.has(item.imdbCode))
    .slice(0, 10)
    .map(({ item, score, reasons }) => {
      seen.add(item.imdbCode);
      return {
        item: {
          title: item.title,
          imdbCode: item.imdbCode,
          backdropUrl: item.backdropUrl,
          posterUrl: item.posterUrl,
        },
        score,
        reasons,
      };
    });
  const { sections: megaSections } = buildGenreMenu(
    catalog.items,
    locale,
  );
  const wideCandidates = index.items
    .filter((item) => item.backdropUrl && item.overview && (item.imdbRating ?? 0) >= 7.2 && isLandingReady(item))
    .sort((a, b) => (b.imdbRating ?? 0) - (a.imdbRating ?? 0) || (b.year ?? 0) - (a.year ?? 0));
  const wideItems = takeFreshCards(wideCandidates, seen, 10);
  const currentYear = new Date().getUTCFullYear();
  const generatedSections: HomeRailSection[] = [
    makeSection("audience-picks", locale === "fa" ? "پیشنهادهای امروز برای شما" : "What to watch next",
      locale === "fa" ? "بر پایهٔ امتیاز و رأی IMDb، محبوبیت تازه و نظر مخاطبان سرونما" : "IMDb ratings, recent popularity and SarvNema audience feedback.",
      discovery.slice(0, 18), "/browse"),
    makeSection(
      "films-2026",
      locale === "fa" ? `فیلم‌های ${currentYear}` : `${currentYear} Movies`,
      locale === "fa" ? "فیلم‌های تازه و به‌روزشده در آرشیو سرونما" : "Fresh movies and recently updated files in the SarvNema archive.",
      uniqueCards(
        catalog.items
          .filter((item) => item.type === "movie" && item.year === currentYear && isLandingReady(item))
          .sort(yearSort),
      ).slice(0, 60),
      `/browse?year=${currentYear}&type=movie`,
    ),
    makeSection(
      "recent-trailers",
      t.home.sections["recent-trailers"].title,
      t.home.sections["recent-trailers"].subtitle,
      uniqueCards(
        catalog.items
          .filter((item) => item.backdropUrl && (item.year ?? 0) >= 2020 && isLandingReady(item))
          .sort(yearSort)
      ).slice(0, 60),
      "/browse?section=recent-films"
    ),
    makeSection(
      "latest-series",
      t.home.sections["latest-series"].title,
      t.home.sections["latest-series"].subtitle,
      uniqueCards(
        catalog.items
          .filter((item) => item.type === "series" && isLandingReady(item))
          .sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || b.linksCount - a.linksCount)
      ).slice(0, 60),
      "/browse?type=series"
    ),
    makeSection(
      "ai-curated",
      t.home.sections["ai-curated"].title,
      t.home.sections["ai-curated"].subtitle,
      aiSearch(index.items, "dark luxury crime drama thriller above 8", 50)
        .map((result) => result.item)
        .filter(isLandingReady),
      "/browse?minScore=8&genre=Crime"
    ),
  ];

  const railPriority = ["audience-picks", "recent-films", "latest-series", "films-2026", "best-movies", "best-series", "latest-animation", "recent-trailers"];
  const candidateRails = [...index.sections, ...generatedSections]
    .filter((section) => section.id !== "old-iranian-films");
  const priorityRails = railPriority
    .map((id) => candidateRails.find((section) => section.id === id))
    .filter((section): section is HomeRailSection => Boolean(section));
  const remainingRails = rotateDaily(candidateRails.filter((section) => !railPriority.includes(section.id)));
  const freshRailOrder=railPriority.slice(0,3);
  const weight=(id:string)=>priorityRails.find(r=>r.id===id)?.items.slice(0,15).reduce((sum,i)=>sum+(views.get(i.imdbCode)??0),0)??0;
  freshRailOrder.sort((a,b)=>weight(b)-weight(a));
  const displayedTitles = new Set([...firstRows,...updatedTitles.map(i=>i.imdbCode)]);
  const landingRails = [...priorityRails, ...remainingRails]
    .map((section) => {
      const candidates = uniqueCards(section.items).filter(isLandingReady);
      const selected = candidates.filter((item) => !displayedTitles.has(item.imdbCode)).slice(0, 15);
      selected.forEach((item) => displayedTitles.add(item.imdbCode));
      return { ...section, items: selected };
    })
    .filter((section) => section.items.length > 0);

  return {
    index,
    pulse: landingPulse(rawUpdates),
    updates,
    newEpisodes,
    heroBanners,
    midBanners,
    initialAiResults,
    landingRails,
    megaSections,
    wideItems,
    weeklyTitles,
    weeklyBasis: weekly.basis, viewedTitles, freshRailOrder,
    updatedTitles,
  };
}

function takeFreshCards(items: VodCard[], seen: Set<string>, limit: number) {
  const fresh: VodCard[] = [];
  for (const item of uniqueCards(items)) {
    if (seen.has(item.imdbCode)) continue;
    seen.add(item.imdbCode);
    fresh.push(item);
    if (fresh.length >= limit) break;
  }
  return fresh;
}

function takeFreshVisual(items: VodCard[], seen: Set<string>, limit: number) {
  const images = new Set<string>();
  const fresh: VodCard[] = [];
  for (const item of uniqueCards(items)) {
    const image = item.backdropUrl ?? item.posterUrl;
    if (!isLandingReady(item) || !image || seen.has(item.imdbCode) || images.has(image)) continue;
    seen.add(item.imdbCode);
    images.add(image);
    fresh.push(item);
    if (fresh.length >= limit) break;
  }
  return fresh;
}

function takeFreshHeroVisual(items: VodCard[], seen: Set<string>, limit: number) {
  const images = new Set<string>();
  const fresh: VodCard[] = [];
  for (const item of uniqueCards(items)) {
    const image = heroBackdropUrl(item);
    if (!isLandingReady(item) || !image || seen.has(item.imdbCode) || images.has(image)) continue;
    seen.add(item.imdbCode);
    images.add(image);
    fresh.push({ ...item, backdropUrl: image });
    if (fresh.length >= limit) break;
  }
  return fresh;
}

function rotateDaily<T>(items: T[]) {
  if (items.length < 2) return items;
  const day = Math.floor(Date.now() / 86_400_000);
  const offset = day % items.length;
  return items.slice(offset).concat(items.slice(0, offset));
}

function prioritizeReleaseUpdates(items: ReleaseUpdate[]) {
  const seenTitles = new Set<string>();
  return [...items]
    .sort((a, b) => {
      const statusRank = (status: ReleaseUpdate["status"]) => status === "available" ? 0 : 1;
      const kindRank = (kind: ReleaseUpdate["kind"]) => kind === "episode" ? 0 : kind === "series" ? 1 : 2;
      return statusRank(a.status) - statusRank(b.status) || Date.parse(b.eventAt) - Date.parse(a.eventAt) || kindRank(a.kind) - kindRank(b.kind);
    })
    .filter((item) => {
      const key = `${item.baseTitle.toLocaleLowerCase().trim()}:${item.year ?? ""}`;
      if (seenTitles.has(key)) return false;
      seenTitles.add(key);
      return true;
    })
    .slice(0, 16);
}

function uniqueCards(items: VodCard[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.imdbCode)) return false;
    seen.add(item.imdbCode);
    return true;
  });
}

/**
 * A newly indexed show can legitimately have one episode, but it should not
 * dominate every discovery rail before the archive has a usable set of files.
 * The detail page and direct search still expose it immediately.
 */
function isLandingReady(item: VodCard) {
  return item.type !== "series" || item.linksCount >= 8;
}

function makeSection(id: string, title: string, subtitle: string, items: VodCard[], href: string): HomeRailSection {
  return {
    id,
    title,
    subtitle,
    total: items.length,
    items,
    href,
  };
}

function buildGenreMenu(items: VodCard[], locale: Locale) {
  const usedImages = new Set<string>();
  const usedIds = new Set<string>();
  const genreBuckets = categoryCardBuckets(items, isLandingReady);
  const genreSections = categoryCounts(items)
    .map(([genre, total], genreIndex) => {
      const candidates = genreBuckets.get(genre.toLowerCase()) ?? [];
      const rotated = candidates.slice((genreIndex * 2) % Math.max(candidates.length, 1))
        .concat(candidates.slice(0, (genreIndex * 2) % Math.max(candidates.length, 1)));
      const artItem = rotated.find((item) => {
        const image = item.backdropUrl ?? item.posterUrl;
        if (!image || usedImages.has(image) || usedIds.has(item.imdbCode)) return false;
        usedImages.add(image);
        usedIds.add(item.imdbCode);
        return true;
      });
      const selected = rotated.filter((item) => item.imdbCode !== artItem?.imdbCode);
      return {
        id: `genre-${encodeURIComponent(genre.toLowerCase())}`,
        title: genre,
        href: `/browse?genre=${encodeURIComponent(genre)}`,
        items: (selected.length ? selected : candidates).slice(0, 6).map(toMegaMenuItem),
        artUrl: artItem?.backdropUrl ?? artItem?.posterUrl ?? null,
        total,
      };
    });
  const classicTitles = uniqueCards(selectVodSection(items, "old-iranian-films"));
  const oldIranianItems = classicTitles.slice(0, 6);
  const oldIranianMenuSection = oldIranianItems.length
    ? [{
        id: "old-iranian-films",
        title: locale === "fa" ? "فیلم‌های قدیمی ایرانی" : "Old Iranian Films",
        href: "/browse?section=old-iranian-films",
        items: oldIranianItems.map(toMegaMenuItem),
        artUrl: oldIranianItems[0]?.backdropUrl ?? oldIranianItems[0]?.posterUrl ?? null,
        total: classicTitles.length,
      }]
    : [];
  const persianTitles = uniqueCards(selectVodSection(items, "persian-movies"));
  const persianSections = persianTitles.length ? [{
    id: "persian-movies",
    title: locale === "fa" ? "فیلم‌های ایرانی" : "Iranian films",
    href: "/browse?section=persian-movies",
    items: persianTitles.slice(0, 6).map(toMegaMenuItem),
    total: persianTitles.length,
  }] : [];
  const iranian = (section: { title: string }) => /iran|ایران/i.test(section.title);
  const sections = [...genreSections.filter(section => !iranian(section)), ...genreSections.filter(iranian), ...persianSections, ...oldIranianMenuSection];
  return { sections };
}

function toMegaMenuItem(item: VodCard): MegaMenuItem {
  return {
    imdbCode: item.imdbCode,
    title: item.title,
    persianTitle: item.persianTitle,
    year: item.year,
    posterUrl: item.posterUrl,
    backdropUrl: item.backdropUrl,
  };
}

function yearSort(a: VodCard, b: VodCard) {
  return (b.year ?? 0) - (a.year ?? 0) || (b.imdbRating ?? 0) - (a.imdbRating ?? 0);
}

function localizeSection(section: HomeRailSection, locale: Locale): HomeRailSection {
  const t = getDictionary(locale);
  const localized = t.home.sections[section.id as keyof typeof t.home.sections];
  if (locale === "fa" && section.id === "latest-animation") {
    return {
      ...section,
      title: "انیمیشن‌های تازه",
      subtitle: "انیمیشن‌های جدید و مجموعه‌های کامل‌تر از آرشیو.",
    };
  }
  if (!localized) return section;
  return { ...section, title: localized.title, subtitle: localized.subtitle };
}

function HomeRail({ section, locale }: { section: HomeRailSection; locale: Locale }) {
  const t = getDictionary(locale);

  return (
    <section className="section rail-section" data-section={section.id}>
      <div className="section-head">
        <div>
          <h2>{section.title}</h2>
          <p className="muted">{section.subtitle}</p>
        </div>
        <Link className="view-all" href={section.href ?? `/browse?section=${section.id}`}>
          {t.common.viewAll}
        </Link>
      </div>
      <PosterRail items={section.items} locale={locale} href={section.href ?? `/browse?section=${section.id}`} />
    </section>
  );
}

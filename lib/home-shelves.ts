import { after } from "next/server";
import { indianFilmShelves } from "@/lib/indian-films";
import { worldCinema } from "@/lib/world-cinema";
import { landingPulse } from "@/lib/landing-pulse";
import { aiSearch } from "@/lib/ai-search";
import { loadReleaseUpdates, selectFreshReleaseUpdates, type ReleaseUpdate } from "@/lib/release-updates";
import { loadVodHomeIndex, loadVodIndex, selectVodSection } from "@/lib/vod-index";
import { categoryCounts, categoryCardBuckets } from "@/lib/category-counts";
import { weeklyDiscovery, recentlyUpdatedTitles } from "@/lib/home-discovery";
import {analyticsEnabled, productAnalytics} from "@/lib/product-analytics-store";
import { loadImdbTrending, loadHeroArtwork } from "@/lib/imdb-trending";
import { rankDiscovery } from "@/lib/discovery-ranking";
import { loadAudienceSignals } from "@/lib/discovery-feedback";
import { selectLandingFilmHero } from "@/lib/landing-film-hero";
import type { VodCard, VodHomeSection } from "@/lib/types";
import { classicHomeFilms } from "@/lib/classic-home";
import type { MegaMenuItem } from "@/components/gradient-menu";
import { getDictionary, type Locale } from "@/lib/i18n";

export type HomeRailSection = VodHomeSection;

const HOME_DATA_TTL_MS = 60_000;
const STALE_HOME_MS = 15 * 60_000;
type HomePageData = Awaited<ReturnType<typeof computeHomePageData>>;
type HomeSnapshot = { expiresAt: number; value?: HomePageData; refreshing?: Promise<HomePageData> };
// Next can load separate bundles for the homepage, browse, and suggestions.
// A single in-process snapshot keeps their ordering consistent without
// rebuilding the whole catalogue for each route. Never share request state.
const runtime = globalThis as typeof globalThis & { sarvnemaHomeShelves?: Map<Locale, HomeSnapshot> };
const homePageDataCache = process.env.NODE_ENV === "production"
  ? runtime.sarvnemaHomeShelves ??= new Map<Locale, HomeSnapshot>()
  : new Map<Locale, HomeSnapshot>();

export async function buildHomePageData(locale: Locale) {
  const now = Date.now();
  const cached: HomeSnapshot = homePageDataCache.get(locale) ?? { expiresAt: 0 };
  homePageDataCache.set(locale, cached);
  const refresh = () => cached.refreshing ??= computeHomePageData(locale)
    .then(value => {
      cached.value = value;
      cached.expiresAt = Date.now() + HOME_DATA_TTL_MS;
      return value;
    })
    .finally(() => { cached.refreshing = undefined; });

  // Only the shared editorial shelves can be stale. The request, session,
  // locale choice and access notice are always handled by HomePage itself.
  if (cached.value && now < cached.expiresAt + STALE_HOME_MS) {
    if (now >= cached.expiresAt && !cached.refreshing) {
      after(async () => {
        if (Date.now() < cached.expiresAt) return;
        try { await refresh(); }
        catch (error) { console.error("Could not refresh home shelves", error); }
      });
    }
    return cached.value;
  }
  return refresh();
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
  const weekly = weeklyDiscovery(catalog.items.filter(isLandingReady), trending, Date.now(), 100);
  const weeklyBasis = weekly.basis, fa = locale === "fa", hi = locale === "hi";
  let views=new Map<string,number>();
  try{if(analyticsEnabled()) views=productAnalytics().titleViews();}catch{/* Analytics is optional. */}
  const viewed=catalog.items.filter(i=>views.has(i.imdbCode)&&i.linksCount>0&&isLandingReady(i)&&(i.posterUrl||i.backdropUrl))
    .sort((a,b)=>views.get(b.imdbCode)!-views.get(a.imdbCode)! || a.imdbCode.localeCompare(b.imdbCode));
  const viewedTitles = viewed.slice(0,12);
  const firstRows=new Set(viewedTitles.map(i=>i.imdbCode));
  const weeklyTitles=weekly.items.slice(0, 18).filter(i=>!firstRows.has(i.imdbCode));
  weeklyTitles.forEach(i=>firstRows.add(i.imdbCode));
  const recent = recentlyUpdatedTitles(catalog.items,Date.now(),catalog.items.length);
  const updatedTitles=recent.slice(0,48).filter(i=>!firstRows.has(i.imdbCode)).slice(0,18);
  const discovery = rankDiscovery([...weeklyTitles, ...updatedTitles, ...trending.filter(item => item.popularity.current)].filter(isLandingReady), signals, 80);
  const heroBanners = selectLandingFilmHero(trending, uniqueCards([
    ...rankDiscovery(catalog.items.filter(item => item.type === 'movie' && artwork[item.imdbCode]), signals, 24),
    ...catalog.items,
  ]), artwork, Date.now(), locale);
  heroBanners.forEach((item) => seen.add(item.imdbCode));
  const { sections: megaSections, classicTitles } = buildGenreMenu(catalog.items, locale);
  const featured = new Set([...seen, ...firstRows, ...updatedTitles.map(item => item.imdbCode)]);
  const classics = classicHomeFilms(classicTitles, featured);
  const allIndia = indianFilmShelves(catalog.items, rawUpdates.items, Date.now(), featured, true);
  const indianFilms = { top: allIndia.top.slice(0,8), latest: allIndia.latest.slice(0,8) };
  for (const film of [...classics, ...indianFilms.top, ...indianFilms.latest]) featured.add(film.imdbCode);
  const world = worldCinema(catalog.items, featured, Date.now(), Infinity);
  const international = locale === "en" ? world.slice(0,12) : [];
  const filmShelves = [...classics, ...indianFilms.top, ...indianFilms.latest, ...international];
  for (const film of filmShelves) seen.add(film.imdbCode);
  const midBanners = takeFreshVisual([
    ...(index.sections.find((section) => section.id === "latest-animation")?.items ?? []).slice(0, 5),
    ...(index.sections.find((section) => section.id === "top-imdb")?.items ?? []).slice(5, 11),
    ...(index.sections.find((section) => section.id === "animation")?.items ?? []).slice(0, 4),
  ], seen, 10);
  const wideCandidates = index.items
    .filter((item) => item.backdropUrl && item.overview && (item.imdbRating ?? 0) >= 7.2 && isLandingReady(item))
    .sort((a, b) => (b.imdbRating ?? 0) - (a.imdbRating ?? 0) || (b.year ?? 0) - (a.year ?? 0));
  const wideItems = takeFreshCards(wideCandidates, seen, 10);
  const currentYear = new Date().getUTCFullYear();
  const generatedSections: HomeRailSection[] = [
    makeSection("audience-picks", locale === "fa" ? "پیشنهادهای امروز برای شما" : locale === "hi" ? "आगे क्या देखें" : "What to watch next",
      locale === "fa" ? "بر پایهٔ امتیاز و رأی IMDb، محبوبیت تازه و نظر مخاطبان سرونما" : locale === "hi" ? "IMDb रेटिंग, हालिया लोकप्रियता और SarvNema दर्शकों की राय के आधार पर।" : "IMDb ratings, recent popularity and SarvNema audience feedback.",
      discovery),
    makeSection(
      "films-2026",
      locale === "fa" ? `فیلم‌های ${currentYear}` : locale === "hi" ? `${currentYear} की फ़िल्में` : `${currentYear} Movies`,
      locale === "fa" ? "فیلم‌های تازه و به‌روزشده در آرشیو سرونما" : locale === "hi" ? "SarvNema पर नई और हाल ही में अपडेट की गई फ़िल्में।" : "Fresh movies and recently updated files in the SarvNema archive.",
      uniqueCards(
        catalog.items
          .filter((item) => item.type === "movie" && item.year === currentYear && isLandingReady(item))
          .sort(yearSort),
      ),
    ),
    makeSection(
      "recent-trailers",
      t.home.sections["recent-trailers"].title,
      t.home.sections["recent-trailers"].subtitle,
      uniqueCards(
        catalog.items
          .filter((item) => item.backdropUrl && (item.year ?? 0) >= 2020 && isLandingReady(item))
          .sort(yearSort)
      ),
    ),
    makeSection(
      "latest-series",
      t.home.sections["latest-series"].title,
      t.home.sections["latest-series"].subtitle,
      uniqueCards(
        catalog.items
          .filter((item) => item.type === "series" && isLandingReady(item))
          .sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || b.linksCount - a.linksCount)
      ),
    ),
    makeSection(
      "ai-curated",
      t.home.sections["ai-curated"].title,
      t.home.sections["ai-curated"].subtitle,
      aiSearch(index.items, "dark luxury crime drama thriller above 8", 50)
        .map((result) => result.item)
        .filter(isLandingReady),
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
  for (const film of filmShelves) displayedTitles.add(film.imdbCode);
  const landingRails = [...priorityRails, ...remainingRails]
    .map((section) => {
      const candidates = uniqueCards(section.items).filter(isLandingReady);
      const selected = candidates.filter((item) => !displayedTitles.has(item.imdbCode)).slice(0, 15);
      selected.forEach((item) => displayedTitles.add(item.imdbCode));
      return { ...section, items: selected };
    })
    .filter((section) => section.items.length > 0);

  const special = {
    "world-cinema": makeSection(
          "world-cinema", fa ? "سفر به دور جهان با سینما" : hi ? "दुनिया भर की फ़िल्में" : "Around the world in film", "One pick per country, each with at least 10,000 IMDb votes.",
          international),
    "viewed-here": makeSection("viewed-here",
          fa ? "پربازدیدهای این هفته در سرونما" : hi ? "इस हफ़्ते SarvNema पर सबसे ज़्यादा देखे गए" : "Most viewed on SarvNema",
          fa ? "براساس بازدید صفحهٔ آثار در هفت روز اخیر." : hi ? "पिछले सात दिनों में फ़िल्मों और सीरीज़ के पेज पर हुई विज़िट के आधार पर।" : "Based on title page views over the last seven days.",
          viewedTitles),
    "imdb-weekly": makeSection("imdb-weekly",
            fa ? (weeklyBasis === "imdb" ? "محبوب‌های امروز IMDb در سرونما" : weeklyBasis === "catalog-week" ? "پیشنهادهای این هفته" : "پیشنهادهایی برای دیدن")
              : hi ? (weeklyBasis === "imdb" ? "आज IMDb पर लोकप्रिय" : "इस हफ़्ते की पसंद") : "This week's watchlist",
            fa ? (weeklyBasis === "imdb" ? "از تازه‌ترین جدول محبوبیت IMDb؛ با لینک صفحهٔ خود اثر در سرونما." : "انتخاب از آرشیو به‌روزشده، با توجه به امتیاز و تعداد رأی IMDb؛ نه جدول زندهٔ محبوبیت.")
              : hi ? (weeklyBasis === "imdb" ? "IMDb की ताज़ा लोकप्रियता सूची से।" : "IMDb रेटिंग और वोटों के आधार पर चुनी गई फ़िल्में और सीरीज़।")
                : "Available catalogue picks using IMDb ratings and vote counts. Not a live chart unless indicated.",
            weeklyTitles),
    "recently-updated": makeSection("recently-updated",
          fa ? "تازه به‌روزشده در آرشیو" : hi ? "हाल ही में अपडेट हुए" : "Recently updated",
          fa ? "به ترتیب آخرین تغییر ثبت‌شدهٔ منابع؛ تاریخ به‌روزرسانی با سال انتشار اثر متفاوت است." : hi ? "कैटलॉग और स्रोतों में हुए हालिया बदलावों के क्रम में।" : "Ordered by actual source/catalog update time, not release year.",
          updatedTitles)
  };

  return {
    index, special,
    collectionData: { catalog, weekly: weekly.items, viewed, recent, allIndia, world, wideCandidates, generatedSections },
    pulse: landingPulse(rawUpdates),
    updates,
    newEpisodes,
    heroBanners,
    midBanners,
    landingRails,
    megaSections,
    wideItems,
    weeklyTitles,
    weeklyBasis: weekly.basis, viewedTitles, freshRailOrder,
    updatedTitles,
    classics,
    international,
    indianFilms,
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

function makeSection(id: string, title: string, subtitle: string, items: VodCard[]): HomeRailSection {
  return {
    id,
    title,
    subtitle,
    total: items.length,
    items,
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
        title: locale === "fa" ? "فیلم‌های قدیمی ایرانی" : locale === "hi" ? "पुरानी ईरानी फ़िल्में" : "Old Iranian Films",
        href: "/browse?section=old-iranian-films",
        items: oldIranianItems.map(toMegaMenuItem),
        artUrl: oldIranianItems[0]?.backdropUrl ?? oldIranianItems[0]?.posterUrl ?? null,
        total: classicTitles.length,
      }]
    : [];
  const persianTitles = uniqueCards(selectVodSection(items, "persian-movies"));
  const persianSections = persianTitles.length ? [{
    id: "persian-movies",
    title: locale === "fa" ? "فیلم‌های ایرانی" : locale === "hi" ? "ईरानी फ़िल्में" : "Iranian films",
    href: "/browse?section=persian-movies",
    items: persianTitles.slice(0, 6).map(toMegaMenuItem),
    total: persianTitles.length,
  }] : [];
  const iranian = (section: { title: string }) => /iran|ایران/i.test(section.title);
  const sections = [...genreSections.filter(section => !iranian(section)), ...genreSections.filter(iranian), ...persianSections, ...oldIranianMenuSection];
  return { sections, classicTitles };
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

/** Reuse the exact homepage selection before applying archive filters and
 * pagination. An empty or expired shelf must never expand to the full site. */
export async function homeCollection(id: string, locale: Locale) {
  const { landingRails, special, collectionData: data, wideItems } = await buildHomePageData(locale);
  const titles = {
    "india-top": { fa: "برترین فیلم‌های هندی", hi: "सबसे ज़्यादा रेटिंग वाली भारतीय फ़िल्में", en: "Top Indian films" },
    "india-new": { fa: "تازه‌ترین فیلم‌های هندی", hi: "नई भारतीय फ़िल्में", en: "New Indian films" },
  };
  if (id === "india-top" || id === "india-new") {
    return { title: titles[id][locale], items: id === "india-top" ? data.allIndia.top : data.allIndia.latest };
  }
  if (id === "wide") {
    return { title: getDictionary(locale).home.wideTitle, items: uniqueCards([...wideItems, ...data.wideCandidates]) };
  }
  if (id === "world-cinema" || id === "viewed-here" || id === "imdb-weekly" || id === "recently-updated") {
    const candidates = { "world-cinema": data.world, "viewed-here": data.viewed, "imdb-weekly": data.weekly, "recently-updated": data.recent };
    return { title: special[id].title, items: uniqueCards([...special[id].items, ...candidates[id]]) };
  }
  const generated = data.generatedSections.find(section => section.id === id);
  const source = generated ?? data.catalog.sections.find(section => section.id === id);
  if (!source) return null;
  const preview = landingRails.find(section => section.id === id)?.items ?? [];
  const candidates = generated?.items ?? (id === "top-imdb"
    ? selectVodSection(data.catalog.items.filter(isLandingReady), id)
    : selectVodSection(data.catalog.items, id).filter(isLandingReady));
  const items = uniqueCards([...preview, ...candidates]);
  return { title: localizeSection(source, locale).title, items: id === "top-imdb" ? items.slice(0, 250) : items };
}

export function localizeSection(section: HomeRailSection, locale: Locale): HomeRailSection {
  const t = getDictionary(locale);
  const localized = t.home.sections[section.id as keyof typeof t.home.sections];
  if (locale !== "en" && section.id === "latest-animation") {
    return {
      ...section,
      title: locale === "hi" ? "नया ऐनिमेशन" : "انیمیشن‌های تازه",
      subtitle: locale === "hi" ? "नई ऐनिमेटेड फ़िल्में और सीरीज़।" : "انیمیشن‌های جدید و مجموعه‌های کامل‌تر از آرشیو.",
    };
  }
  if (!localized) return section;
  return { ...section, title: localized.title, subtitle: localized.subtitle };
}

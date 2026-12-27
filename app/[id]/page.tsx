import { decodedParams } from "@/lib/route-params";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ArrowDown, ArrowUpLeft, Clock3, Film, Play, Star } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { YaldaOrnament } from "@/components/yalda-ornament";
import { DeferredBackgroundVideo } from "@/components/deferred-background-video";
import { DownloadButton } from "@/components/ui/download-animation";
import { LanguageToggle } from "@/components/language-toggle";
import { StructuredData } from "@/components/structured-data";
import { TitleTabs, type TitleTabsItem } from "@/components/title-tabs";
import { WatchTogetherLauncher } from "@/components/watch-together-launcher";
import { isRegionalPlaybackSource, regionalPlaybackHint } from "@/lib/playback-help";
import { findVodItem, normalizeVodType } from "@/lib/catalog";
import { buildSeasonSummaries, movieDownloadSources } from "@/lib/downloads";
import { formatNumber, getDictionary, typeLabel } from "@/lib/i18n";
import { playableLinks } from "@/lib/link-labels";
import { getOldIranianFilmMedia, getClassicPlaybackSources } from "@/lib/old-iranian-media";
import { classicProviderLabel, classicProviderPage } from "@/lib/classic-provider-pages";
import { getLocale } from "@/lib/server-locale";
import { vodJsonLd, vodMetadata } from "@/lib/seo";
import { localizedTitle } from "@/lib/title-display";
import { subzoneSearchUrl } from "@/lib/subtitles";
import { sizedImageUrl } from "@/lib/image-url";
import { bestDownloadLink, detailHeroVideo, titleDownloadLinks } from "@/lib/title-presentation";
import type { VodItem } from "@/lib/types";
import styles from "./detail.module.css";
import { validPublisherPlayer } from "@/lib/publisher-player";
import { contentRestriction } from '@/lib/content-restrictions.mjs';
import { RestrictedTitleActions } from '@/components/restricted-title-actions';
import { EntityFaqSection } from '@/components/entity-faq';
import { vodFaqs } from '@/lib/entity-seo';
import { getGlorytoonDownloads } from '@/lib/glorytoon-source-store';
import {ContentShare} from '@/components/content-share';

type Props = { params: Promise<{ id: string }> };
export const revalidate = 300;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await findVodItem((await decodedParams(params)).id);
  return item ? vodMetadata(item) : { title: "Title not found" };
}

export default async function DetailPage({ params }: Props) {
  const locale = await getLocale();
  const fa = locale === "fa";
  const t = getDictionary(locale);
  const requestedId = (await decodedParams(params)).id;
  const item = await findVodItem(requestedId);
  if (!item) notFound();
  if (requestedId !== item.imdbCode) permanentRedirect(`/${encodeURIComponent(item.imdbCode)}`);
  const publisherDownloads = await getGlorytoonDownloads(item);

  const isSeries = normalizeVodType(item.type) === "series";
  const downloads = titleDownloadLinks(item.links);
  const regionalSource = downloads.find(isRegionalPlaybackSource);
  const playable = playableLinks(downloads, { isSeries, title: item.title, includeAlternateFiles: true });
  const best = isSeries ? null : bestDownloadLink(downloads);
  const seasons = buildSeasonSummaries(downloads);
  const movieFiles = isSeries ? [] : movieDownloadSources(downloads);
  const heroVideo = detailHeroVideo(item);
  const oldMedia = getOldIranianFilmMedia(item.id) ?? getOldIranianFilmMedia(item.imdbCode);
  const youtube = getClassicPlaybackSources(item.id)?.[0] ?? getClassicPlaybackSources(item.imdbCode)?.[0] ?? oldMedia?.youtubeVideos[0] ?? item.youtubeVideos?.[0];
  const publisher = validPublisherPlayer(item.publisherPlayer);
  const providerPage = classicProviderPage(item.imdbCode);
  const canPlay = playable.length > 0 || Boolean(youtube) || Boolean(publisher);
  const comingSoon = !canPlay && downloads.length === 0;
  const watchHref = `/watch/${item.imdbCode}`;
  const heroBackdrop = item.backdropUrl ?? oldMedia?.backdropUrl ?? item.posterUrl;
  const posterUrl = item.posterUrl ?? oldMedia?.posterUrl;
  const title = localizedTitle(item, fa ? "fa" : "en");
  const overview = fa ? item.persianOverview || item.overview : item.overview;
  const genres = fa && item.persianGenres?.length ? item.persianGenres : item.genres ?? [];
  const isOldIranianArchive = item.source === "old-iranian-archive";
  const youtubeSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${item.persianTitle || item.title} ${item.year ?? ""} فیلم کامل`)}`;
  const playHint = publisher?.provider === "aparat" ? (fa ? "پخش در همین صفحه با آپارات" : "Watch with Aparat") : !playable.length && youtube && !publisher ? (fa ? "پخش با YouTube · ممکن است ورود لازم باشد" : "YouTube · sign-in may be required") : publisher ? (fa ? "پخش در پلیر رسمی ناشر" : "Official publisher player") : fa ? isSeries ? "انتخاب فصل، قسمت و کیفیت" : "انتخاب کیفیت و شروع تماشا" : isSeries ? "Choose season, episode & quality" : "Choose quality & start watching";

  return (
    <RestrictedTitleActions restricted={Boolean(contentRestriction(item))} locale={locale}>
    <div className={`shell ${styles.page}`} data-media-theme="cinema" data-mobile-title="true" dir={fa ? "rtl" : "ltr"}>
      <StructuredData data={vodJsonLd(item)} />
      <section className={styles.hero} aria-labelledby="title-heading">
        {heroBackdrop && <img className={styles.backdrop} src={sizedImageUrl(heroBackdrop, 1280) ?? undefined} alt="" decoding="async" />}
        {heroVideo && <DeferredBackgroundVideo key={heroVideo} src={heroVideo} poster={sizedImageUrl(heroBackdrop, 1280)} locale={locale} />}
        <div className={styles.shade} aria-hidden="true" />
        <div className={styles.inner}>
          <header className={styles.topbar} data-seasonal-header>
            <BrandLogo locale={locale} compact />
            <nav className={styles.breadcrumb} aria-label={fa ? "مسیر صفحه" : "Breadcrumb"}>
              <Link href="/">{t.common.home}</Link><span aria-hidden="true">/</span>
              <Link href={`/browse?type=${isSeries ? "series" : "movie"}`}>{isSeries ? t.common.series : t.common.films}</Link>
              <span aria-hidden="true">/</span><span aria-current="page">{title}</span>
            </nav>
            <LanguageToggle locale={locale} />
          </header>
          <div className={styles.heroGrid}>
            <aside className={styles.posterPanel} data-yalda-hero-cover>
              <div className={styles.posterFrame}>
                {posterUrl ? <img className={styles.poster} src={sizedImageUrl(posterUrl, 500) ?? undefined} alt={title} loading="eager" fetchPriority="high" decoding="async" /> : <Film className={styles.posterFallback} aria-hidden="true" />}
                {canPlay && <Link href={watchHref} className={styles.posterPlay} aria-label={`${t.common.playOnline} · ${title}`}>
                  <span className={styles.playOrb}><Play size={28} fill="currentColor" aria-hidden="true" /></span>
                  <span><strong>{t.common.playOnline}</strong><small>{playHint}</small></span>
                </Link>}
              </div>
              <YaldaOrnament id={item.imdbCode} />
              <span className={styles.posterCaption}>{fa ? isSeries ? "سریال در سرونما" : "سینما در سرونما" : "SARVNEMA CINEMA"}</span>
            </aside>
            <div className={styles.copy}>
              <div className={styles.eyebrow}><Film size={15} aria-hidden="true" /><span>{typeLabel(isSeries ? "series" : "movie", locale)}</span><span>{item.year}</span>{item.certificate && <span>{item.certificate}</span>}</div>
              <h1 id="title-heading">{title}</h1>
              {comingSoon && <p className={styles.availability} data-coming-soon role="status"><strong>{fa ? 'به‌زودی' : 'Coming soon'}</strong> · {fa ? 'لینک نسخهٔ کامل هنوز در سرونما موجود نیست. با اضافه شدن لینک، این برچسب خودکار برداشته می‌شود.' : 'No full-release links in SarvNema yet. This label disappears automatically when a release is added.'}</p>}
              {title !== item.title && <p className={styles.original} dir="auto">{item.title}</p>}
              <div className={styles.facts}>
                {item.imdbRating != null && <a href={item.imdbUrl ?? `https://www.imdb.com/title/${item.imdbCode}/`} target="_blank" rel="noreferrer" className={styles.rating} aria-label={`IMDb ${item.imdbRating} / 10`}>
                  <Star size={17} fill="currentColor" aria-hidden="true" /><b dir="ltr">IMDb {item.imdbRating.toFixed(1)}</b>
                  {!!item.imdbVotes && <small>{formatNumber(item.imdbVotes, locale)} {fa ? "رأی" : "votes"}</small>}
                </a>}
                {item.runtimeMinutes ? <span><Clock3 size={16} aria-hidden="true" />{item.runtimeMinutes} {fa ? "دقیقه" : "min"}</span> : null}
                {isSeries && seasons.length > 0 && <a href="#downloads"><Film size={16} aria-hidden="true" />{seasons.length} {fa ? "فصل در آرشیو" : "seasons in archive"}</a>}
              </div>
              <div className={styles.genres}>{genres.slice(0, 5).map(genre => <span key={genre}>{genre}</span>)}</div>
              {overview && <details className={styles.synopsis}>
                <summary><span>{overview}</span><b>{fa ? "درباره داستان" : "Read synopsis"} <ArrowDown size={13} aria-hidden="true" /></b></summary>
              </details>}
              <div className={styles.actions}>
                {canPlay && <Link href={watchHref} className={styles.primaryPlay}><Play size={21} fill="currentColor" />{t.common.playOnline}</Link>}
                <Link href="#downloads" className={styles.secondary}><ArrowDown size={18} aria-hidden="true" />{fa ? isSeries ? "فصل‌ها و دانلودها" : "کیفیت‌ها و دانلود" : isSeries ? "Seasons & downloads" : "Quality & downloads"}</Link>
                <WatchTogetherLauncher locale={locale} placement="inline" preset={canPlay ? { itemId: item.imdbCode, title, posterUrl: posterUrl ?? null } : undefined} />
                {best && <DownloadButton href={best.url} title={title} quality={best.quality ?? undefined} itemId={item.imdbCode} posterUrl={posterUrl} label={fa ? `بهترین فایل · ${best.quality || "دانلود"}` : `Best file · ${best.quality || "Download"}`} />}
                {!canPlay && isOldIranianArchive && <a href={youtubeSearchUrl} target="_blank" rel="noreferrer" className={styles.secondary}><Play size={18} aria-hidden="true" />{fa ? "جست‌وجوی نسخه در YouTube" : "Search YouTube"}</a>}
              </div>
              {!canPlay && <p className={styles.availability}>{isOldIranianArchive && fa ? "این عنوان در فهرست آرشیوی ثبت شده، اما لینک پخشِ تأییدشده ندارد. لینک منبع و جست‌وجوی YouTube پایین در دسترس‌اند؛ هنگام پیدا شدن نسخهٔ عمومیِ قابل‌پخش، همان‌جا به پلیر اضافه می‌شود." : fa ? "نسخه قابل پخش آنلاین هنوز در آرشیو نیست؛ لینک‌های موجود را در بخش دانلود بررسی کنید." : "No browser-playable release is available yet. Check the available download links below."}</p>}
              {regionalSource && <details className="source-region-notice"><summary>{fa ? "راهنمای VPN و محدودیت منبع" : "VPN & source availability"}</summary><p>{regionalPlaybackHint(fa, regionalSource)}</p></details>}
              {item.imdbCode === "tt13918446" && (
                <nav className={styles.externalLinks} data-series-listings aria-labelledby="series-listings-label">
                  <strong id="series-listings-label">{fa ? "صفحهٔ سریال در سایت‌های دیگر" : "Series pages on other sites"}</strong>
                  <a href="https://bamabin.com/series/harry-potter/" target="_blank" rel="noopener noreferrer">
                    {fa ? "بامابین · نیاز به اشتراک" : "Bamabin · Subscription required"}<ArrowUpLeft size={14} aria-hidden />
                  </a>
                  <a href="https://9movie.info/series/harry-potter-2026" target="_blank" rel="noopener noreferrer">
                    {fa ? "ناین‌مووی · ورود برای دانلود" : "9Movie · Sign in to download"}<ArrowUpLeft size={14} aria-hidden />
                  </a>
                </nav>
              )}
              <div className={styles.externalLinks}>
                <ContentShare kind="video" id={item.imdbCode} title={title}/>
                {providerPage && <a href={providerPage} target="_blank" rel="noopener noreferrer">
                  {classicProviderLabel(locale)}<ArrowUpLeft size={14} aria-hidden/>
                </a>}
                {/^tt\d+$/.test(item.imdbCode)&&<a href={`https://www.imdb.com/title/${item.imdbCode}/reviews/`} target="_blank" rel="noopener noreferrer">{fa?"دیدگاه تماشاگران در IMDb":locale==="hi"?"IMDb दर्शक समीक्षाएँ":"IMDb audience reviews"}<ArrowUpLeft size={14} aria-hidden/></a>}
                <Link prefetch={false} href={"/torrents?" + new URLSearchParams({ q:item.title.slice(0,120), type:"movies" })}>{fa ? "جستجوی تورنت" : "Search torrents"}<ArrowUpLeft size={14} aria-hidden /></Link>
                <a href={subzoneSearchUrl(item.title, item.year)} target="_blank" rel="noreferrer">{t.title.subzoneSubtitles}<ArrowUpLeft size={14} aria-hidden="true" /></a>
                {item.sourcePageUrl && <a href={item.sourcePageUrl} target="_blank" rel="noreferrer">{fa ? "صفحه منبع" : "Source page"}<ArrowUpLeft size={14} aria-hidden="true" /></a>}
                {item.publisherSourceUrl && <a href={item.publisherSourceUrl} target="_blank" rel="noreferrer">{fa ? `صفحه ناشر · ${item.publisherName ?? "MovieLandz"}` : `Publisher page · ${item.publisherName ?? "MovieLandz"}`}<ArrowUpLeft size={14} aria-hidden="true" /></a>}
                {!canPlay && isOldIranianArchive && <a href={youtubeSearchUrl} target="_blank" rel="noreferrer">{fa ? "جست‌وجوی YouTube" : "Search YouTube"}<ArrowUpLeft size={14} aria-hidden="true" /></a>}
                {item.imdbUrl && <a href={item.imdbUrl} target="_blank" rel="noreferrer">IMDb<ArrowUpLeft size={14} aria-hidden="true" /></a>}
              </div>
            </div>
          </div>
        </div>
      </section>
      <main className={styles.content}>
        <TitleTabs key={item.imdbCode} item={toTitleTabsItem(item)} isSeries={isSeries} seasons={seasons} movieFiles={movieFiles} publisherDownloads={publisherDownloads} playbackUrls={playable.map(link => link.url)} episodePlayback={Object.fromEntries([...playable].reverse().filter(link => link.season && link.episode).map(link => [`${link.season}:${link.episode}`, link.url]))} locale={locale} />
        <EntityFaqSection items={vodFaqs(item)} />
      </main>
      <nav className={styles.mobileDock} aria-label={fa ? "دسترسی سریع پخش و دانلود" : "Quick playback and downloads"}>
        {canPlay && <Link className={styles.dockPlay} href={watchHref}><Play size={19} fill="currentColor" aria-hidden="true" />{t.common.playOnline}</Link>}
        <WatchTogetherLauncher locale={locale} placement="inline" preset={canPlay ? { itemId: item.imdbCode, title, posterUrl: posterUrl ?? null } : undefined} label={fa ? "تماشای همزمان" : "Watch together"} />
        <Link className={styles.dockDownload} href="#downloads" aria-label={fa ? "فصل‌ها و دانلودها" : "Episodes & downloads"}><ArrowDown size={19} aria-hidden="true" /></Link>
      </nav>
    </div>
    </RestrictedTitleActions>
  );
}

function toTitleTabsItem(item: VodItem): TitleTabsItem {
  return {
    title: item.title, imdbCode: item.imdbCode, type: item.type, year: item.year,
    overview: item.overview, persianOverview: item.persianOverview, persianTitle: item.persianTitle,
    youtubeVideos: getClassicPlaybackSources(item.id) ?? getClassicPlaybackSources(item.imdbCode) ?? item.youtubeVideos ?? undefined,
    endYear: item.endYear, releaseDate: item.releaseDate, certificate: item.certificate,
    countries: item.countries, languages: item.languages, qualities: item.qualities,
    keywords: item.keywords?.slice(0, 14), companies: item.companies?.slice(0, 8),
    credits: item.credits?.slice(0, 30), imdbVideos: item.imdbVideos?.slice(0, 10),
    imdbImages: item.imdbImages?.slice(0, 20), movieshoImages: item.movieshoImages?.slice(0, 20),
    backdropUrl: item.backdropUrl, posterUrl: item.posterUrl, source: item.source,
  };
}

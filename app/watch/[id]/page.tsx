import { decodedParams } from "@/lib/route-params";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageToggle } from "@/components/language-toggle";
import { VodPlayer } from "@/components/vod-player";
import { WatchTogetherInvite } from "@/components/watch-together-invite";
import { YouTubePlayer } from "@/components/youtube-player";
import { SubtitleList } from "@/components/subtitle-list";
import { StructuredData } from "@/components/structured-data";
import { findVodItem, normalizeVodType } from "@/lib/catalog";
import { getDictionary } from "@/lib/i18n";
import { playbackSourceLabel, playableLinks } from "@/lib/link-labels";
import { watchSourceSelection } from "@/lib/player-source-memory";
import { getOldIranianFilmMedia } from "@/lib/old-iranian-media";
import { classicWatchUploads } from "@/lib/classic-downloads";
import { classicProviderLabel, classicProviderPage } from "@/lib/classic-provider-pages";
import { getLocale } from "@/lib/server-locale";
import { subzoneSearchUrl } from "@/lib/subtitles";
import { absoluteUrl, titleMetadata, videoJsonLd } from "@/lib/seo";
import { localizedTitle } from "@/lib/title-display";
import { watchPartyDetails } from "@/lib/watch-party-media";
import { WatchTogetherLauncher } from "@/components/watch-together-launcher";
import styles from "./watch.module.css";
import { validPublisherPlayer } from "@/lib/publisher-player";
import { PublisherFilmPlayer } from "@/components/publisher-film-player";
import { contentRestriction } from '@/lib/content-restrictions.mjs';
import { ContentRestrictionNotice } from '@/components/content-restriction-notice';
import { mirroredImageUrl } from "@/lib/image-url";
import {ContentShare} from '@/components/content-share';

type Props = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export const revalidate = 300;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await decodedParams(params);
  const item = await findVodItem(id);
  if (!item) return { title: "Watch page not found" };
  return {
    ...titleMetadata({
    title: `Watch ${item.title} online | SarvNema`,
    description: `Watch ${item.title} online with available quality, subtitles and synchronized watch-together options.`,
    pathname: `/watch/${item.imdbCode}`,
    image: item.backdropUrl || item.posterUrl,
    keywords: ["تماشای آنلاین", `Watch ${item.title}`, "watch together", "online player", "subtitle"],
    }),
    robots: { index: false, follow: false },
  };
}

export default async function WatchPage({ params, searchParams }: Props) {
  const locale = await getLocale();
  const t = getDictionary(locale);
  const { id } = await decodedParams(params);
  const query = await searchParams;
  const resume = query?.resume;
  const item = await findVodItem(id);
  if (!item) notFound();
  if (id !== item.imdbCode) {
    const preserved = new URLSearchParams();
    for (const [key, value] of Object.entries(query || {})) for (const part of Array.isArray(value) ? value : value === undefined ? [] : [value]) preserved.append(key, part);
    permanentRedirect(`/watch/${encodeURIComponent(item.imdbCode)}${preserved.size ? `?${preserved}` : ''}`);
  }
  if (contentRestriction(item)) return <ContentRestrictionNotice locale={locale} />;

  const isSeries = normalizeVodType(item.type) === "series";
  const { sources: links, requested, initialSource } = watchSourceSelection(
    playableLinks(item.links, { isSeries, title: item.title, includeAlternateFiles: true }),
    item.imdbCode, typeof resume === "string" ? resume : undefined,
    typeof query?.season === "string" ? Number(query.season) : undefined,
    typeof query?.episode === "string" ? Number(query.episode) : undefined,
  );
  const oldFilmMedia = getOldIranianFilmMedia(item.id) ?? getOldIranianFilmMedia(item.imdbCode);
  const providerPage = classicProviderPage(item.imdbCode);
  const reviewed = classicWatchUploads(item, query?.player === "youtube" ? query.video : undefined);
  const uploads = (reviewed
    ?? oldFilmMedia?.youtubeVideos ?? item.youtubeVideos ?? []).filter(source => source.playbackStatus !== "unavailable");
  const embedded = !links.length ? validPublisherPlayer(item.publisherPlayer) : null;
  const wantsYouTube = query?.player === "youtube" && (query.video === undefined || reviewed?.[0]?.videoId === query.video);
  const youtubeSource = ((!links.length && !embedded) || wantsYouTube) ? uploads[0] : null;
  const publisher = youtubeSource ? null : embedded;
  const partySources = links.map((link, index) => ({
    url: link.url,
    label: playbackSourceLabel(link, index, isSeries),
    quality: link.quality,
    season: isSeries ? link.season ?? null : null,
    episode: isSeries ? link.episode ?? null : null,
    subtitleUrl: link.subtitleUrl ?? null,
  }));
  const heroImage = item.backdropUrl ?? item.posterUrl ?? oldFilmMedia?.backdropUrl ?? null;
  const displayTitle = localizedTitle(item, locale);
  const displayOverview = locale === "fa" ? item.persianOverview || item.overview : item.overview;
  const displayGenres = locale === "fa" && item.persianGenres?.length ? item.persianGenres : item.genres;
  const partySource = partySources.find(source => source.url === requested?.url) || partySources[0];
  const partyMedia = partySource && !youtubeSource ? {
    itemId: item.imdbCode,
    title: item.title,
    posterUrl: heroImage,
    source: partySource,
    sources: partySources,
    details: watchPartyDetails(item),
  } : null;
  const videoData = videoJsonLd(item, links[0]?.url ?? null);

  return (
    <main className={`shell ${styles.page}`} data-media-theme="cinema" dir={locale === "fa" ? "rtl" : "ltr"}>
      <StructuredData data={{ "@context": "https://schema.org", "@graph": [videoData, { "@type": "WebPage", url: absoluteUrl(`/watch/${item.imdbCode}`), name: displayTitle }].filter(Boolean) }} />
      <header className={styles.header} data-seasonal-header>
        <BrandLogo locale={locale} compact />
        <nav><Link href={`/${item.imdbCode}`}>{t.common.details}</Link><Link href={`/${item.imdbCode}#downloads`}>{locale === "fa" ? "دانلودها" : "Downloads"}</Link><LanguageToggle locale={locale} /></nav>
      </header>
      <div className={styles.layout}>
        <section className={styles.main}>
          {!links.length && !publisher && !youtubeSource ? <div role="status" className="player-choice-card" dir={locale === 'fa' ? 'rtl' : 'ltr'}>
            <h2>{locale === 'fa' ? 'نسخهٔ کامل برای پخش موجود نیست' : 'No full-length playback source available'}</h2>
            <p>{providerPage
              ? locale === "fa" ? "برای بررسی دسترسی، صفحهٔ فیلم را در IMVBox باز کنید." : locale === "hi" ? "उपलब्धता देखने के लिए IMVBox पर फ़िल्म का पेज खोलें।" : "Check availability on the film’s IMVBox page."
              : locale === 'fa' ? 'ممکن است صفحهٔ ناشر فقط تریلر داشته باشد. تریلر را به‌جای فیلم کامل پخش نمی‌کنیم.' : 'The publisher may only have a trailer. Previews are not presented as full releases.'}</p>
            <Link href={`/${item.imdbCode}`}>{locale === 'fa' ? 'بازگشت به اطلاعات اثر و منابع ناشر' : 'Back to title details and publisher sources'}</Link>
          </div> : publisher ? <PublisherFilmPlayer locale={locale} source={publisher} title={displayTitle} poster={mirroredImageUrl(heroImage)} /> : youtubeSource ? <YouTubePlayer source={youtubeSource} alternatives={uploads.slice(1)} title={displayTitle} locale={locale} /> : <VodPlayer itemId={item.imdbCode} initialSource={initialSource} resumeFromHistory={query?.history === "1"} autoPlay={query?.play==='1'} title={item.title} posterUrl={heroImage} links={links} isSeries={isSeries} locale={locale} />}
          {!!uploads.length && (!!links.length || !!embedded) && <Link prefetch={false} className={styles.downloadLink}
            href={"/watch/" + item.imdbCode + (youtubeSource ? "" : "?player=youtube")}>
            {youtubeSource ? (locale === "fa" ? "بازگشت به پخش آرشیو" : locale === "hi" ? "संग्रह पर वापस" : "Back to archive player")
              : locale === "fa" ? "پخش از یوتیوب" : locale === "hi" ? "YouTube पर चलाएँ" : "Use YouTube player"}
          </Link>}
          {providerPage && <a className={styles.downloadLink} target="_blank" rel="noopener noreferrer" href={providerPage}>
            {classicProviderLabel(locale)} ↗
          </a>}
          <div className={styles.titleRow}>
            <ContentShare kind="video" id={item.imdbCode} title={displayTitle} season={requested?.season} episode={requested?.episode}/>
            <div><h1>{displayTitle}</h1><p>{item.year} · {isSeries ? t.common.series : t.common.films}{item.imdbRating ? ` · IMDb ${item.imdbRating.toFixed(1)}` : ""}</p></div>
            {partyMedia ? <WatchTogetherInvite locale={locale} placement="player" label={locale === "fa" ? "تماشای همزمان" : "Watch together"} media={partyMedia} /> : <WatchTogetherLauncher placement="inline" locale={locale} />}
          </div>
          <details className={styles.description}><summary>{locale === "fa" ? "درباره فیلم و منابع" : "About this title & sources"}</summary>
            {displayOverview && <p>{displayOverview}</p>}
            <div className={styles.genres}>{displayGenres?.slice(0, 5).map(genre => <span key={genre}>{genre}</span>)}</div>
            <a href={subzoneSearchUrl(item.title, item.year)} target="_blank" rel="noreferrer">{t.title.subzoneSubtitles}</a>
          </details>
        </section>
        <aside className={styles.sidebar}>
          {item.posterUrl && <Link href={`/${item.imdbCode}`} className={styles.posterLink}><img src={mirroredImageUrl(item.posterUrl)} alt={displayTitle} loading="lazy" decoding="async" /><span>{locale === "fa" ? "صفحه فیلم و همه نسخه‌ها" : "Title details & all versions"}</span></Link>}
          <h2>{locale === "fa" ? "پخش و دانلود" : "Watch & download"}</h2>
          <p>{locale === "fa" ? "کیفیت و قسمت را از تنظیمات پلیر تغییر دهید. اگر منبع باز نشد، لینک‌ها و نسخه‌های دیگر را بررسی کنید." : "Change quality and episode in player settings. If a source fails, check alternative versions."}</p>
          <Link className={styles.downloadLink} href={`/${item.imdbCode}#downloads`}>{locale === "fa" ? "همه کیفیت‌ها و قسمت‌ها" : "All qualities & episodes"} ↗</Link>
        </aside>
      </div>
      <div className={styles.subtitles}><SubtitleList imdbCode={item.imdbCode} title={displayTitle} locale={locale} /></div>
    </main>
  );
}

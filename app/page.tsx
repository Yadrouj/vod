import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccessNotice } from "@/components/access-notice";
import { ACCESS_NOTICE_COOKIE, offerAccessNotice, temporaryAccessEnabled } from "@/lib/temporary-access";
import { APP_WEB_ORIGIN } from "@/lib/app-origin";
import { CinemaLoader } from "@/components/cinema-loader";
import { CountryDiscovery } from "@/components/country-discovery";
import { FilmLandingHero } from "@/components/cinema-landing-hero";
import { ClassicFilmShelf } from "@/components/classic-film-shelf";
import { IndianFilmShelves } from "@/components/indian-shelves";
import { IndianMusicShelf } from "@/components/indian-music-shelf";
import { FocusRail } from "@/components/focus-rail";
import { GradientMenu } from "@/components/gradient-menu";
import { LandingSeoContent } from "@/components/landing-seo-content";
import { NewsRail } from "@/components/news-rail";
import { MagazineRail } from '@/components/magazine-rail';
import { MusicRail } from "@/components/music-rail";
import { LandingPulse } from "@/components/landing-pulse";
import landingStyles from "@/components/landing-refresh.module.css";
import { PeopleRail } from "@/components/people-rail";
import { PosterRail } from "@/components/poster-rail";
import { ReleaseUpdatesRail } from "@/components/release-updates-rail";
import { StructuredData } from "@/components/structured-data";
import { WideRail as WideRailComponent } from "@/components/wide-rail";
import { PublicPartyRooms } from "@/components/public-party-rooms";
import { getDictionary, type Locale } from "@/lib/i18n";
import { loadVodNews } from "@/lib/news";
import { getLocale } from "@/lib/server-locale";
import { loadTopPeople } from "@/lib/top-people";
import { loadMusicHomeIndex } from "@/lib/music";
import { filmLandingContent, landingJsonLd } from "@/lib/landing-seo";
import { titleMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { LandingEntry } from "@/components/landing-entry";
import { buildHomePageData, localizeSection, type HomeRailSection } from "@/lib/home-shelves";

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const content = filmLandingContent(await getLocale());
  const metadata = titleMetadata({
    title: content.metaTitle, description: content.description, pathname: "/", keywords: content.keywords,
  });
  return { ...metadata, title: { absolute: content.metaTitle } };
}

export default async function HomePage() {
  const locale = await getLocale();
  const request = await headers();
  const showNotice = temporaryAccessEnabled() && !request.has('rsc') && offerAccessNotice(Object.fromEntries(request));
  return <main className={`shell film-spotify-page ${landingStyles.landing}`} data-media-theme="cinema" data-home-locale={locale}>
    {showNotice && <AccessNotice locale={locale} origin={APP_WEB_ORIGIN} cookieName={ACCESS_NOTICE_COOKIE} />}
    <LandingEntry locale={locale}/>
    <Suspense key={locale} fallback={<div className={landingStyles.placeholder} aria-busy="true">
      <CinemaLoader label={locale === "fa" ? "در حال دریافت پیشنهادها" : locale === "hi" ? "सुझाव लोड हो रहे हैं" : "Loading recommendations"} />
    </div>}><HomeShelves locale={locale}/></Suspense>
  </main>;
}

async function HomeShelves({locale}:{locale:Locale}) {
  const {
    index, special,
    updates,
    pulse,
    newEpisodes,
    heroBanners,
    midBanners,
    landingRails,
    megaSections,
    wideItems,
    weeklyTitles, viewedTitles, freshRailOrder,
    weeklyBasis,
    updatedTitles,
    classics,
    international,
    indianFilms,
  } = await buildHomePageData(locale);
  const content = filmLandingContent(locale);
  const india = <IndianFilmShelves shelves={indianFilms} locale={locale} />;
  const hi = locale === "hi";
  const fa = locale === "fa";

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
      <StructuredData data={landingJsonLd(content, "/")} />
      <section className="film-landing-shell">
        <GradientMenu
          homeCompact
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
        {hi && <>{india}<IndianMusicShelf locale={locale} /></>}
        {international.length > 0 && <HomeRail locale={locale} section={special["world-cinema"]} />}
        {viewedTitles.length > 0 && <HomeRail locale={locale} section={special["viewed-here"]} />}
        {weeklyTitles.length > 0 && <section id="popular-imdb" data-weekly-basis={weeklyBasis}>
          <HomeRail locale={locale} section={special["imdb-weekly"]} />
        </section>}
        {fa && <><ClassicFilmShelf films={classics} locale={locale} />{india}</>}
        {updatedTitles.length > 0 && <HomeRail locale={locale} section={special["recently-updated"]} />}
        {freshLandingRails.map((section) => <HomeRail key={section.id} section={localizeSection(section, locale)} locale={locale} />)}
        <ReleaseUpdatesRail items={newEpisodes} variant="episodes" locale={locale} generatedAt={updates.generatedAt} asOf={updates.asOf} />
        <ReleaseUpdatesRail items={updates.items} locale={locale} generatedAt={updates.generatedAt} asOf={updates.asOf} />
        <CountryDiscovery locale={locale} />
        {locale === "en" && india}
        {!fa && <ClassicFilmShelf films={classics} locale={locale} />}
        {primaryLandingRails.map((section) => (
          <HomeRail key={section.id} section={localizeSection(section, locale)} locale={locale} />
        ))}
        <FocusRail items={midBanners} locale={locale} />
        <WideRailComponent items={wideItems} locale={locale} />
        {!hi && <IndianMusicShelf locale={locale} />}
        <Suspense fallback={null}><OptionalShelf kind="music" locale={locale}/></Suspense>
        <PublicPartyRooms mode="watch" locale={locale} />
        {remainingLandingRails.map((section) => (
          <HomeRail key={section.id} section={localizeSection(section, locale)} locale={locale} />
        ))}
        <Suspense fallback={null}><OptionalShelf kind="people" locale={locale}/></Suspense>
        <LandingSeoContent content={content} />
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

function HomeRail({ section, locale }: { section: HomeRailSection; locale: Locale }) {
  const t = getDictionary(locale);

  return (
    <section className="section rail-section" data-section={section.id}>
      <div className="section-head">
        <div>
          <h2>{section.title}</h2>
          <p className="muted">{section.subtitle}</p>
        </div>
        <Link className="view-all" href={`/browse?collection=${encodeURIComponent(section.id)}`}>
          {t.common.viewAll}
        </Link>
      </div>
      <PosterRail items={section.items} locale={locale} label={section.title} href={`/browse?collection=${encodeURIComponent(section.id)}`} />
    </section>
  );
}

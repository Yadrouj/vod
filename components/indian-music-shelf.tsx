import Form from "next/form";
import Link from "next/link";
import { ArrowUpRight, AudioLines, Music2, Play, Search } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import {
  indianMusic, indianMusicHref, indianMusicSources, indianSourceHref, searchIndianMusic,
  type IndianMusicSource, type IndianTrack,
} from "@/lib/indian-music";
import { MusicHorizontalRail } from "./music-horizontal-rail";
import styles from "./indian-music-shelf.module.css";

const copy = {
  fa: {
    title: "موسیقی هند", all: "همه آهنگ‌ها و منابع", local: "پخش در سرونما",
    provider: "منابع", open: "مشاهدهٔ منابع", search: "جستجو",
    placeholder: "نام آهنگ یا خواننده", allSources: "همه منابع",
    found: "نتایج موسیقی هند", empty: "آهنگی در این فهرست پیدا نشد.",
    explanation: "آهنگ‌های موجود در آرشیو را در سرونما پخش کنید. سایر آهنگ‌ها در صفحهٔ منبع قابل دسترسی‌اند.",
  },
  hi: {
    title: "भारत के हिट गाने", all: "सभी गाने और स्रोत", local: "SarvNema पर सुनें",
    provider: "स्रोत", open: "स्रोत देखें", search: "खोजें",
    placeholder: "गाने या कलाकार का नाम", allSources: "सभी स्रोत",
    found: "भारतीय संगीत के नतीजे", empty: "इस सूची में कोई गाना नहीं मिला।",
    explanation: "कैटलॉग में मौजूद गाने SarvNema पर सुनें। अन्य गानों के लिए उनके स्रोत का पेज खोलें।",
  },
  en: {
    title: "Indian hits & classics", all: "All songs & sources", local: "Play on SarvNema",
    provider: "Sources", open: "View sources", search: "Search",
    placeholder: "Song or artist name", allSources: "All sources",
    found: "Indian music results", empty: "No tracks found in this collection.",
    explanation: "Listen to existing catalog tracks in SarvNema. Open the publisher’s page for other songs.",
  },
};

function sourceNames(track: IndianTrack) {
  return track.catalog?.provider ?? track.sources.map(id => indianMusicSources[id].name).join(" · ");
}

export function IndianMusicShelf({ locale }: { locale: Locale }) {
  const text = copy[locale];
  return (
    <section className={styles.shelf} id="indian-music" dir={locale === "fa" ? "rtl" : "ltr"} aria-labelledby="indian-music-title">
      <div className={styles.head}>
        <h2 id="indian-music-title">{text.title}</h2>
        <Link prefetch={false} href="/music?indian=1" className={styles.more}>{text.all} <ArrowUpRight size={14} /></Link>
      </div>
      <MusicHorizontalRail label={text.title} className={styles.row}>
        {indianMusic.slice(0, 14).map(track => {
          const { title, artist, persianTitle, catalog } = track;
          const source = sourceNames(track);
          return (
            <Link key={title} href={indianMusicHref(track)} prefetch={false} className={styles.card} aria-label={`${title} · ${source} · ${catalog ? text.local : text.open}`}>
              <div className={styles.cover} aria-hidden="true">
                <span className={styles.disc}><AudioLines size={26} /></span>
                <b>{title}</b>
                <i>{catalog ? <Play size={17} fill="currentColor" /> : <ArrowUpRight size={19} />}</i>
              </div>
              <span className={styles.artist} dir="auto" title={artist ?? persianTitle}>{artist ?? (locale === "fa" ? persianTitle : title)}</span>
              <span className={styles.service} title={source}>{source}</span>
            </Link>
          );
        })}
      </MusicHorizontalRail>
    </section>
  );
}

function IndianTrackList({ tracks, locale, source }: {
  tracks: readonly IndianTrack[]; locale: Locale; source?: IndianMusicSource;
}) {
  const text = copy[locale];
  return <ul className={styles.trackList}>
    {tracks.map(track => (
      <li key={track.title} className={styles.track} data-indian-track>
        <div className={styles.trackArt} aria-hidden="true"><Music2 size={24} /></div>
        <div className={styles.trackInfo}>
          <strong dir="auto">{track.title}</strong>
          {locale === "fa" && <span>{track.persianTitle}</span>}
          {track.artist && <span dir="auto">{track.artist}</span>}
        </div>
        <div className={styles.trackActions}>
          {track.catalog && <Link href={indianMusicHref(track)} prefetch={false} className={styles.playLink}>
            <Play size={15} fill="currentColor" />
            <span>{text.local}<small>{track.catalog.provider}</small></span>
          </Link>}
          {track.sources.filter(id => !source || id === source).map(id => (
            <a key={id} href={indianSourceHref(track, id)} target="_blank" rel="noopener noreferrer" data-indian-source={id} aria-label={`${track.title} · ${indianMusicSources[id].name} · ${text.open}`}>
              {indianMusicSources[id].name} <ArrowUpRight size={14} />
            </a>
          ))}
        </div>
      </li>
    ))}
  </ul>;
}

export function IndianMusicDirectory({ locale, query, source }: {
  locale: Locale; query: string; source?: IndianMusicSource;
}) {
  const text = copy[locale];
  const tracks = searchIndianMusic(query, source);
  return (
    <section className={styles.directory} dir={locale === "fa" ? "rtl" : "ltr"} data-indian-directory>
      <h1>{text.title}</h1>
      <p>{text.explanation}</p>
      <Form action="/music" prefetch={false} className={styles.search}>
        <input type="hidden" name="indian" value="1" />
        <input name="q" dir="auto" type="search" defaultValue={query} maxLength={160} placeholder={text.placeholder} aria-label={text.placeholder} />
        <select name="source" defaultValue={source ?? ""} aria-label={text.provider}>
          <option value="">{text.allSources}</option>
          {Object.entries(indianMusicSources).map(([id, value]) => <option key={id} value={id}>{value.name}</option>)}
        </select>
        <button type="submit"><Search size={18} /> {text.search}</button>
      </Form>
      <nav className={styles.publishers} aria-label={text.provider}>
        {Object.values(indianMusicSources).map(value => <a key={value.name} href={value.url} target="_blank" rel="noopener noreferrer">{value.name} <ArrowUpRight size={14} /></a>)}
      </nav>
      <h2>{text.found} · {tracks.length.toLocaleString(locale)}</h2>
      {tracks.length ? <IndianTrackList tracks={tracks} locale={locale} source={source} /> : <p>{text.empty}</p>}
    </section>
  );
}

export function IndianMusicMatches({ locale, tracks, query }: {
  locale: Locale; tracks: readonly IndianTrack[]; query: string;
}) {
  if (!tracks.length) return null;
  const text = copy[locale];
  return <section className={styles.directory} dir={locale === "fa" ? "rtl" : "ltr"} data-indian-matches>
    <div className={styles.head}>
      <h2>{text.found} · {tracks.length.toLocaleString(locale)}</h2>
      <Link prefetch={false} href={`/music?indian=1&q=${encodeURIComponent(query)}`} className={styles.more}>{text.all} <ArrowUpRight size={14} /></Link>
    </div>
    <IndianTrackList locale={locale} tracks={tracks.slice(0, 8)} />
  </section>;
}

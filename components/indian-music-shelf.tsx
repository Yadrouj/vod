import Link from "next/link";
import { ArrowUpRight, AudioLines, Play } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import { indiaChart, indianMusic } from "@/lib/indian-music";
import { MusicHorizontalRail } from "./music-horizontal-rail";
import styles from "./indian-music-shelf.module.css";

const copy = {
  fa: { title: "موسیقی هند", chart: "پرشنونده", classic: "خاطره‌انگیز", source: "منتخب جدول اپل موزیک هند", local: "پخش در سرونما", listen: "شنیدن در اپل موزیک" },
  hi: { title: "भारत के हिट गाने", chart: "चार्ट हिट", classic: "सदाबहार", source: "Apple Music भारत चार्ट से चयन", local: "SarvNema पर सुनें", listen: "Apple Music पर सुनें" },
  en: { title: "Indian hits & classics", chart: "Chart pick", classic: "Classic", source: "Chart picks from Apple Music India", local: "Play on SarvNema", listen: "Listen on Apple Music" },
};

export function IndianMusicShelf({ locale }: { locale: Locale }) {
  const text = copy[locale];
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(indiaChart.date));
  return (
    <section className={styles.shelf} id="indian-music" dir={locale === "fa" ? "rtl" : "ltr"} aria-labelledby="indian-music-title">
      <div className={styles.head}>
        <h2 id="indian-music-title">{text.title}</h2>
        <small>{text.source} · <time dateTime={indiaChart.date}>{date}</time></small>
      </div>
      <MusicHorizontalRail label={text.title} className={styles.row}>
        {indianMusic.map(({ href, artist, title, kind }) => {
          const local = href.startsWith("/");
          const label = `${title} · ${artist} · ${local ? text.local : text.listen}`;
          const card = (
            <>
              <div className={styles.cover} aria-hidden="true">
                <span className={styles.badge}>{text[kind]}</span>
                <span className={styles.disc}><AudioLines size={26} /></span>
                <b>{title}</b>
                <i>{local ? <Play size={17} fill="currentColor" /> : <ArrowUpRight size={19} />}</i>
              </div>
              <span className={styles.artist} title={artist}>{artist}</span>
              <span className={styles.service}>{local ? text.local : "Apple Music"}</span>
            </>
          );
          return local
            ? <Link key={href} href={href} prefetch={false} className={styles.card} aria-label={label}>{card}</Link>
            : <a key={href} href={href} className={styles.card} target="_blank" rel="noopener noreferrer" aria-label={label}>{card}</a>;
        })}
      </MusicHorizontalRail>
    </section>
  );
}

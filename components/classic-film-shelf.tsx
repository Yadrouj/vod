import Image from "next/image";
import Link from "next/link";
import { Film, Play } from "lucide-react";
import { classicSources } from "@/lib/classic-sources";
import type { Locale } from "@/lib/i18n";
import { sizedImageUrl } from "@/lib/image-url";
import { classicHomeFilms } from "@/lib/classic-home";
export { classicHomeFilms };
import { ShelfAnchor } from "./shelf-anchor";
import { FilmRail } from "./poster-rail-controls";
import styles from "./landing-film-shelves.module.css";

const labels = {
  fa: {
    title: "فیلم‌های قدیمی ایرانی", archive: "آرشیو کامل", all: (n: string) => `تماشای ${n} فیلم`,
    direct: "پخش مستقیم", embedded: "پخش از منبع", play: "پخش",
  },
  en: {
    title: "Iranian classics", archive: "Full archive", all: (n: string) => `Watch all ${n}`,
    direct: "Direct", embedded: "Web player", play: "Play",
  },
  hi: {
    title: "पुरानी ईरानी फ़िल्में", archive: "पूरा संग्रह", all: (n: string) => `सभी ${n} देखें`,
    direct: "सीधे देखें", embedded: "वेब प्लेयर", play: "चलाएँ",
  },
};

export function ClassicFilmShelf({ films, locale }: { films: ReturnType<typeof classicHomeFilms>; locale: Locale }) {
  if (!films.length) return null;
  const copy = labels[locale];
  const numbers = new Intl.NumberFormat(locale, { useGrouping: false });
  return <div id="classics" className={styles.shelves}>
    <ShelfAnchor id="classics" />
    <section data-section="old-iranian-films" aria-labelledby="classics-heading">
      <header className={styles.head}>
        <div>
          <h2 id="classics-heading">{copy.title}</h2>
          <Link href="/browse?section=old-iranian-films" className={styles.archive} prefetch={false}>
            <Film aria-hidden size={15} /> {copy.archive}
          </Link>
        </div>
        <Link href="/classics" prefetch={false}>{copy.all(numbers.format(classicSources.length))}</Link>
      </header>
      <FilmRail className={styles.rail} label={copy.title} locale={locale}>
        {films.map(film => {
          const title = locale === "fa" ? film.fa : film.en;
          const poster = sizedImageUrl(film.posterUrl, 320);
          const year = locale === "fa" ? film.persianYear : film.year;
          const player = film.direct ? copy.direct : copy.embedded;
          return <Link key={film.imdbCode} data-classic-film={film.imdbCode} href={"/watch/" + film.imdbCode}
            prefetch={false} className={styles.card} aria-label={[copy.play, title, player].join(" · ")}>
            <span className={styles.art}>
              {poster && <Image unoptimized src={poster} alt="" width={320} height={480}
                loading="lazy" fetchPriority="low" decoding="async" />}
              <b className={styles.play} aria-hidden><Play size={15} fill="currentColor" /></b>
            </span>
            <strong dir="auto">{title}</strong>
            <span className={styles.meta}>
              <span>{year && numbers.format(year)}</span>
              <span dir="auto">{player}</span>
            </span>
          </Link>;
        })}
      </FilmRail>
    </section>
  </div>;
}

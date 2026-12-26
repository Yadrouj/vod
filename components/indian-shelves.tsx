import Image from "next/image";
import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import { sizedImageUrl } from "@/lib/image-url";
import { localizedTitle } from "@/lib/title-display";
import type { IndianShelves } from "@/lib/indian-films";
import { ShelfAnchor } from "./shelf-anchor";
import { FilmRail } from "./poster-rail-controls";
import styles from "./landing-film-shelves.module.css";

const hindiTitles: Record<string, string> = {
  tt23849204: "12वीं फ़ेल", tt28089784: "पंजाब ’95", tt10534500: "#होम", tt15097216: "जय भीम",
  tt10189514: "सूररई पोट्ट्रु", tt9263550: "रॉकेट्री · द नंबी इफ़ेक्ट", tt7466810: "777 चार्ली",
  tt20850406: "सीता रामम", tt34365591: "महावतार नरसिंह", tt39139925: "धुरंधर · द रिवेंज",
  tt27548557: "धमाल 4", tt35064672: "कॉकटेल 2", tt28363783: "अल्फ़ा", tt15464188: "इक्कीस",
  tt29540862: "भूत बंगला", tt31969779: "ओ रोमियो", tt28540171: "वेलकम टू द जंगल",
};

const copy = {
  fa: {
    india: "سینمای هند", top: "برترین فیلم‌های هندی", latest: "تازه‌ترین فیلم‌های هندی",
    votes: "براساس امتیاز IMDb با دست‌کم ۱۰ هزار رأی", year: "به ترتیب سال انتشار", all: "مشاهدهٔ همه",
  },
  en: {
    india: "Indian cinema", top: "Top Indian films", latest: "New Indian films",
    votes: "By IMDb rating with at least 10,000 votes", year: "By release year", all: "View all",
  },
  hi: {
    india: "भारतीय सिनेमा", top: "सबसे ज़्यादा रेटिंग वाली भारतीय फ़िल्में", latest: "नई भारतीय फ़िल्में",
    votes: "कम से कम 10,000 वोटों के साथ IMDb रेटिंग के आधार पर", year: "रिलीज़ के साल के अनुसार", all: "सभी देखें",
  },
};

export function IndianFilmShelves({ shelves, locale }: { shelves: IndianShelves; locale: Locale }) {
  const labels = copy[locale];
  if (!shelves.top.length && !shelves.latest.length) return null;
  return <section id="india" className={styles.shelves} aria-label={labels.india}>
    <ShelfAnchor id="india" />
    {(["top", "latest"] as const).map(kind => {
      const top = kind === "top";
      const id = top ? "india-top" : "india-new";
      const section = top ? "best-movies" : "recent-films";
      return shelves[kind].length > 0 && <section key={id} data-section={id} aria-labelledby={id + "-title"}>
        <header className={styles.head}>
          <div>
            <h2 id={id + "-title"}>{labels[kind]}</h2>
            <p>{top ? labels.votes : labels.year}</p>
          </div>
          <Link href={`/browse?country=India&type=movie&section=${section}&collection=${id}`} prefetch={false} aria-label={labels.all + " · " + labels[kind]}>
            {labels.all}
          </Link>
        </header>
        <FilmRail className={styles.rail} locale={locale} label={labels[kind]}>
          {shelves[kind].map((item, index) => {
            const key = item.imdbCode || item.id;
            const title = locale === "hi" ? hindiTitles[key] ?? item.title : localizedTitle(item, locale);
            const poster = sizedImageUrl(item.posterUrl, 320);
            return <Link href={"/" + encodeURIComponent(key)} key={key} className={styles.card}
              title={title} prefetch={false} data-indian-film={key}>
              <span className={styles.art}>
                {poster && <Image unoptimized src={poster} alt="" width={320} height={480}
                  loading="lazy" fetchPriority="low" decoding="async" />}
                {top && <b aria-hidden="true">{index + 1}</b>}
              </span>
              <strong dir="auto">{title}</strong>
              <span className={styles.meta}>
                <span>{item.year}</span>
                {!!item.imdbRating && <span dir="ltr">IMDb {item.imdbRating.toFixed(1)}</span>}
              </span>
            </Link>;
          })}
        </FilmRail>
      </section>;
    })}
  </section>;
}

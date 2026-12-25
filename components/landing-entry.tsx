import Link from "next/link";
import Form from "next/form";
import { CirclePlus, Sparkles, TreePine, ChevronLeft, ChevronRight } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import { YaldaPlaylistLink } from "./yalda-playlist-link";
import styles from "./landing-entry.module.css";

/** Always in the first response, even while the shelves are warming up. */
export function LandingEntry({locale}:{locale:Locale}) {
  const fa = locale === "fa";
  const Arrow = fa ? ChevronLeft : ChevronRight;
  return <section className={styles.band} aria-labelledby="sarvnema-intro">
    <div className={styles.entry}>
      <div className={styles.intro}>
        <h1 id="sarvnema-intro">{fa ? "سرونما، موتور جستجوی فیلم، سریال و موسیقی" : "SarvNema · Film, series and music search engine"}</h1>
        <Link className={styles.premiere} href="/tt13918446" prefetch={false}>
          <TreePine size={16} aria-hidden />
          {fa ? "کریسمس با هری پاتر" : "Christmas with Harry Potter"}
          <Arrow size={15} aria-hidden />
        </Link>
        <nav className={styles.links} aria-label={fa ? "کاوش" : "Explore"}>
          <Link href="/browse">{fa ? "فیلم و سریال" : "Watch"}</Link>
          <Link href="/music">{fa ? "موسیقی" : "Listen"}</Link>
          <Link href="/documentaries">{fa ? "مستند" : "Documentaries"}</Link>
          <YaldaPlaylistLink locale={locale} />
        </nav>
      </div>
      <Form className={styles.find} data-search-surface="" role="search" action="/discover" prefetch={false}>
        <Link className={styles.spark} prefetch={false} href="/discover"
          title={fa ? "نمونه‌های جستجوی توصیفی" : "Try a search by description"}
          aria-label={fa ? "نمونه‌های جستجوی توصیفی" : "Try a search by description"}>
          <Sparkles size={20} aria-hidden />
        </Link>
        <input name="q" type="search" dir="auto" minLength={2} maxLength={160} enterKeyHint="search"
          aria-label={fa ? "جستجو با اسم یا توضیح فیلم، سریال و موسیقی" : "Search films, series and music by name or description"}
          placeholder={fa ? "اسم، داستان یا حال‌وهوای آهنگ…" : "A title, a scene or a mood…"} />
        <button type="submit">{fa ? "بگرد" : "Find"}<Arrow size={17} aria-hidden /></button>
      </Form>
      <Link className={styles.request} href="/request" prefetch={false}>
        <CirclePlus size={18} aria-hidden />{fa ? "درخواست اثر" : "Request a title"}
      </Link>
    </div>
  </section>;
}

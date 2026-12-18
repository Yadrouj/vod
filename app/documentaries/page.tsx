import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Globe2 } from "lucide-react";
import { PosterRail } from "@/components/poster-rail";
import { loadDocumentaryListings } from "@/lib/documentaries";
import { getLocale } from "@/lib/server-locale";
import { titleMetadata } from "@/lib/seo";
import { browseVodIndex, loadVodIndex } from "@/lib/vod-index";
import styles from "./documentaries.module.css";

export const metadata: Metadata = titleMetadata({
  title: "مستندها؛ فیلم و سریال مستند",
  description: "مستندهای فیلم و سریال در سرونما، به همراه فهرست عنوان‌ها و لینک منابع بیرونی برای کشف مستندهای بیشتر.",
  pathname: "/documentaries",
});
export const revalidate = 300;

export default async function DocumentariesPage() {
  const [locale, index, sources] = await Promise.all([getLocale(), loadVodIndex(), loadDocumentaryListings()]);
  const fa = locale === "fa";
  const collection = browseVodIndex(index, { genre: "Documentary" }, 12);
  return <main className="shell" dir={fa ? "rtl" : "ltr"} data-documentary-page>
    <div className={"wrap " + styles.page}>
      <header className={styles.hero}>
        <Link href="/">{fa ? "خانهٔ سرونما" : "SarvNema home"}</Link>
        <span><Globe2 size={20} aria-hidden />{fa ? "دنیای واقعی، داستان‌های واقعی" : "True stories from around the world"}</span>
        <h1>{fa ? "مستندها" : "Documentaries"}</h1>
        <p>{fa ? "از طبیعت و تاریخ تا زندگی آدم‌ها؛ فیلم و سریال مستند را از آرشیو سرونما و فهرست منابع دیگر پیدا کن." :
          "Explore nature, history and extraordinary lives. Browse our documentary archive or discover titles from other catalogs."}</p>
        <Link className={styles.cta} href="/browse?genre=Documentary">{fa ? "همهٔ مستندهای سرونما" : "Browse all documentaries"} <ArrowUpRight size={16} aria-hidden /></Link>
      </header>
      {!!collection.items.length && <section aria-labelledby="documentary-library">
        <h2 id="documentary-library">{fa ? "در آرشیو سرونما" : "On SarvNema"}</h2>
        <PosterRail items={collection.items} locale={locale} href="/browse?genre=Documentary" />
      </section>}
      <section aria-labelledby="documentary-sources">
        <h2 id="documentary-sources">{fa ? "کشف مستند در منابع دیگر" : "Explore other documentary catalogs"}</h2>
        <p>{fa ? "این پیوندها در وب‌سایت منبع باز می‌شوند؛ شرایط دسترسی و پخش را همان‌جا بررسی کن." : "These links open on the source websites. Check each site for availability and viewing options."}</p>
        <div className={styles.sources}>
          {sources.map(source => <article key={source.id}>
            <h3>{fa ? source.fa : source.en}</h3>
            {source.items.length > 0 && <ul>{source.items.map(item => <li key={item.url}><a href={item.url} target="_blank" rel="noreferrer">
              <bdi>{item.title}</bdi> {item.year && !item.title.includes(String(item.year)) ? <small>{item.year}</small> : null}
            </a></li>)}</ul>}
            <a className={styles.sourceLink} href={source.url} target="_blank" rel="noreferrer">{fa ? "دیدن فهرست مستندها" : "Open documentary listings"} <ArrowUpRight size={16} aria-hidden /></a>
          </article>)}
        </div>
      </section>
    </div>
  </main>;
}

import Link from "next/link";
import Image from "next/image";
import { Play, Clapperboard, Download } from "lucide-react";
import { DownloadList, FilmLookup } from "./film-lookup";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageToggle } from "@/components/language-toggle";
import { getLocale } from "@/lib/server-locale";
import { classicSources } from "@/lib/classic-sources";
import { classicProviderLabel, classicProviderPage } from "@/lib/classic-provider-pages";
import { loadOldIranianVodIndex } from "@/lib/vod-index";
import { sizedImageUrl } from "@/lib/image-url";
import styles from "./classic.module.css";

export const metadata = { title:"فیلم‌های قدیمی ایرانی | SarvNema Classics" };

export default async function ClassicsPage({searchParams}: {searchParams:Promise<{video?:string|string[]}>}) {
  const [locale, archive, query] = await Promise.all([getLocale(), loadOldIranianVodIndex(), searchParams]);
  const fa = locale === "fa";
  const posters = new Map(archive.items.map(i=>[i.imdbCode,i.posterUrl]));
  const publisherFilms = archive.items.flatMap(item => {
    const href = classicProviderPage(item.imdbCode);
    return href ? [{ href, title: fa ? item.persianTitle || item.title : item.title }] : [];
  });
  const count = (n:number) => n.toLocaleString(fa ? "fa-IR" : locale === "hi" ? "hi-IN" : "en",{useGrouping:false});
  return <main className={styles.page} dir={fa?"rtl":"ltr"}>
    <header><BrandLogo locale={locale} compact/><LanguageToggle locale={locale}/></header>
    <h1>{fa ? "سینمای قدیم ایران" : locale === "hi" ? "ईरानी क्लासिक्स" : "Iranian classics"}</h1>
    <p>{fa ? "پخش بدون نیاز به حساب گوگل" : locale === "hi" ? "बिना Google खाते के देखें" : "Watch without a Google account"} · <Link href="/browse?section=old-iranian-films">{fa?"آرشیو کامل":locale === "hi" ? "पूरा संग्रह" : "Full archive"}</Link></p>
    <FilmLookup items={archive.items} locale={locale} video={typeof query.video==="string" ? query.video : undefined}/>
    {publisherFilms.length > 0 && <details className={styles.publisher}>
      <summary>{classicProviderLabel(locale)} ({count(publisherFilms.length)})</summary>
      <div>{publisherFilms.map(({href, title}) =>
        <a key={href} href={href} target="_blank" rel="noopener noreferrer"><bdi>{title}</bdi> ↗</a>
      )}</div>
    </details>}
    {(["direct","aparat","archive"] as const).map(provider=>{
      const rows=classicSources.filter(r=>provider==="direct" ? r.files.length : provider==="aparat" ? r.aparat : r.archiveId);
      if (!rows.length) return null;
      return <section key={provider}>
        <h2>{provider==="direct" ? (fa ? "پخش مستقیم" : locale === "hi" ? "सीधे देखें" : "Direct playback") : provider==="archive" ? "Internet Archive" : (fa?"پخش با آپارات":locale === "hi" ? "Aparat पर देखें" : "Watch with Aparat")} <small>{count(rows.length)}</small></h2>
        <div className={styles.grid}>{rows.map(row=>{
          const title=fa?row.fa:row.en;
          const poster=sizedImageUrl(posters.get(row.id),342);
          return <article key={row.id}>
            <Link className={styles.art} href={"/watch/"+row.id} prefetch={false} aria-label={(fa?"پخش ":locale === "hi" ? "चलाएँ · " : "Play ")+title}>
              {poster ? <Image unoptimized width={342} height={513} loading="lazy" decoding="async" alt="" src={poster}/> : <Clapperboard aria-hidden/>}
              <span><Play size={17} fill="currentColor" aria-hidden/></span>
            </Link>
            <Link href={"/"+row.id} prefetch={false}><strong dir="auto">{title}</strong></Link>
            <small>{count(fa?row.year:row.year+621)} · {count(Math.round(row.seconds/60))} {fa?"دقیقه":locale === "hi" ? "मिनट" : "min"}</small>
            {row.files.length > 0 && <details className={styles.downloads}>
              <summary><Download size={15}/>{fa?"دانلود":locale==="hi"?"डाउनलोड":"Download"}</summary>
              <DownloadList id={row.id} locale={locale}/>
            </details>}
          </article>;
        })}</div>
      </section>;
    })}
  </main>;
}

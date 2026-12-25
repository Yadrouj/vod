"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, Info, Pause, Play, TrendingUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { WatchTogetherLauncher } from "@/components/watch-together-launcher";
import { getDictionary, type Locale, typeLabel } from "@/lib/i18n";
import { sizedImageUrl } from "@/lib/image-url";
import { heroImageSrc } from "@/lib/hero-art";
import { localizedTitle } from "@/lib/title-display";
import { titleSynopsis } from "@/lib/title-synopsis";
import type { VodCard } from "@/lib/types";
import type { TrendingTitle } from "@/lib/imdb-trending";
import styles from "./cinema-landing-hero.module.css";
import { isAwaitingTitleLinks } from '@/lib/title-availability';

// Short summaries for featured titles whose provider copy repeats the headline.
const featureCopy: Record<string, Record<Locale, string>> = {
  tt33764258: {
    hi: "ट्रॉय का युद्ध ख़त्म हो गया है। इथाका लौटने के लिए ओडीसियस को अब उफ़नते समुद्र और देवताओं के क्रोध का सामना करना होगा।",
    fa: "جنگ تروا تمام شده، اما راه خانه هنوز دراز است. اودیسئوس برای رسیدن به ایتاکا باید از خشم خدایان و دام‌های دریا جان سالم به در ببرد.",
    en: "The Trojan War is over. Between Odysseus and his home on Ithaca stand a hostile sea and the wrath of the gods.",
  },
  tt27165187: {
    hi: "ओक स्ट्रीट के लोग एक सुबह जागते हैं तो पूरी बस्ती एक अनजान दुनिया में है। घर लौटने का रास्ता उन्हें मिलकर तलाशना होगा।",
    fa: "ساکنان خیابان اوک یک روز چشم باز می‌کنند و می‌بینند محله‌شان به جایی ناآشنا منتقل شده است. حالا باید راهی برای بازگشت پیدا کنند.",
    en: "The residents of Oak Street wake to find their neighborhood in a strange new world. Getting home will take all of them.",
  },
  "familymovie-1d54809b31d464fb": {
    hi: "एक दूरदराज़ के अस्पताल में पार्सल पहुँचाने गया कूरियर एक जानलेवा महामारी के बीच फँस जाता है।",
    fa: "یک پیک برای تحویل بسته‌ای به بیمارستان راهی می‌شود و در میانهٔ شیوع یک بیماری مرگبار، راه برگشتش را گم می‌کند.",
    en: "A courier on a delivery to a remote hospital is caught in the middle of a deadly outbreak.",
  },
};

export function FilmLandingHero({ items, locale }: { items: (VodCard & { popularity?: TrendingTitle["popularity"] })[]; locale: Locale }) {
  const [index, setIndex] = useState(0);
  const [rotating, setRotating] = useState(true);
  const [engaged, setEngaged] = useState(false);
  const [loadedArtwork, setLoadedArtwork] = useState<string | null>(null);
  const stage = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(true);
  const touch = useRef<number | null>(null);
  const fa = locale === "fa";
  const t = getDictionary(locale);
  const total = items.length;
  const active = total ? index % total : 0;
  const item = items[active];
  useEffect(() => {
    if (!stage.current || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || !rotating || engaged || total < 2) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches) setIndex(value => (value + 1) % total);
    }, 8000);
    return () => clearInterval(timer);
  }, [visible, rotating, engaged, total]);
  if (!item) return null;
  const select = (next: number) => { setIndex((next + total) % total); setRotating(false); };
  const displayTitle = localizedTitle(item, locale);
  const synopsis = featureCopy[item.imdbCode]?.[locale] ?? titleSynopsis(item, locale);
  const trend = item.popularity;
  const comingSoon = isAwaitingTitleLinks(item);
  return <section className={styles.hero} data-cinema-hero data-featured-count={total} dir={fa ? "rtl" : "ltr"} aria-roledescription="carousel" aria-label={fa ? "فیلم‌های منتخب" : locale === "hi" ? "चुनिंदा फ़िल्में" : "Featured films"}
    ref={stage}
    onMouseEnter={() => setEngaged(true)} onMouseLeave={() => setEngaged(false)}
    onFocusCapture={() => setEngaged(true)} onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) setEngaged(false); }}
    onTouchStart={e => { touch.current = e.touches[0].clientX; }} onTouchEnd={e => {
      if ((e.target as HTMLElement).closest("a, button, input")) return;
      const delta = e.changedTouches[0].clientX - (touch.current ?? e.changedTouches[0].clientX);
      if (Math.abs(delta) > 60) select(active + (delta > 0 ? -1 : 1) * (fa ? -1 : 1));
      touch.current = null;
    }}>
    <div className={styles.art} aria-hidden="true">
      {items.map((entry, position) => <div key={entry.imdbCode} className={`${styles.slide} ${position === active ? styles.active : ""}`}>
        {(position === active || loadedArtwork === entry.imdbCode || visible && loadedArtwork === item.imdbCode && position === (active + 1) % total) && <picture>
          {entry.posterUrl && <source media="(max-width: 600px)" srcSet={sizedImageUrl(entry.posterUrl, 780) ?? entry.posterUrl} />}
          <img src={entry.backdropUrl ? heroImageSrc(entry.backdropUrl, 1920) : undefined} alt="" loading={position === active ? "eager" : "lazy"} fetchPriority={position === active ? "high" : "low"} decoding="async" onLoad={() => { if (position === active) setLoadedArtwork(entry.imdbCode); }} onError={() => { if (position === active) setLoadedArtwork(entry.imdbCode); }} />
        </picture>}
      </div>)}
    </div>
    <div className={styles.snow} aria-hidden="true" />
    <div className={styles.content}>
      <div className={styles.copy} aria-live={rotating ? "off" : "polite"} aria-atomic="true">
        <span className={styles.eyebrow}><TrendingUp size={16} />{trend ? (trend.current ? (fa ? "ترند روز IMDb" : locale === "hi" ? "आज IMDb पर ट्रेंडिंग" : "Trending today on IMDb") : (fa ? "آخرین ترند ثبت‌شدهٔ IMDb" : locale === "hi" ? "IMDb की ताज़ा रैंकिंग" : "Latest recorded IMDb trend")) : (fa ? "برای تماشای بعدی شما" : locale === "hi" ? "आपके लिए ख़ास" : "Your next great watch")}</span>
        <h2 dir="auto">{displayTitle}</h2>
        {comingSoon && <p className="coming-soon-notice">{fa ? 'به‌زودی · لینک نسخهٔ کامل هنوز در سرونما موجود نیست' : locale === "hi" ? "जल्द आ रही है · पूरी फ़िल्म के लिंक अभी उपलब्ध नहीं हैं" : 'Coming soon · Full-release links are not available yet'}</p>}
        <div className={styles.meta}><b dir="ltr">IMDb {item.imdbRating?.toFixed(1) ?? "—"}</b><span>{item.year}</span><span>{typeLabel(item.type, locale)}</span><span>{item.genres.slice(0, 2).join(" · ")}</span></div>
        {synopsis && <p className={styles.overview} dir="auto">{synopsis}</p>}
        <div className={styles.actions} data-hero-actions data-coming-soon={comingSoon}>
          <Link className={styles.play} href={!comingSoon ? `/watch/${item.imdbCode}` : `/${item.imdbCode}`}><Play size={22} fill="currentColor" />{!comingSoon ? t.common.playOnline : t.common.details}</Link>
          {!comingSoon && <WatchTogetherLauncher locale={locale} placement="inline" preset={{ itemId: item.imdbCode, title: displayTitle, posterUrl: item.posterUrl }} />}
          <Link className={styles.details} href={`/${item.imdbCode}`} aria-label={`${t.common.details} · ${displayTitle}`} title={t.common.details}>
            <Info size={20} aria-hidden="true" /><span className={styles.detailsLabel}>{t.common.details}</span>
            {fa ? <ChevronLeft className={styles.detailsArrow} size={12} aria-hidden="true" /> : <ChevronRight className={styles.detailsArrow} size={12} aria-hidden="true" />}
          </Link>
        </div>
        {trend && <a className={styles.source} href={trend.sourceUrl} target="_blank" rel="noreferrer">{fa ? "رتبهٔ ترند IMDb" : locale === "hi" ? "IMDb ट्रेंडिंग रैंक" : "IMDb trend rank"} #{trend.rank} · {new Intl.DateTimeFormat(fa ? "fa-IR" : locale === "hi" ? "hi-IN" : "en-US", { month: "short", day: "numeric", timeZone: "Asia/Tehran" }).format(new Date(trend.observedAt))}</a>}
      </div>
      <div className={styles.bottom}>
        {total > 1 && <div className={styles.navigation} dir="ltr">
          <span className={styles.position} aria-hidden="true">{String(active + 1).padStart(2, "0")} <span>/ {String(total).padStart(2, "0")}</span></span>
          <button type="button" onClick={() => select(active - 1)} aria-label={fa ? "عنوان قبلی" : locale === "hi" ? "पिछली फ़िल्म" : "Previous title"}><ChevronLeft size={20} /></button>
          <div className={styles.dots}>{items.map((entry, i) => <button key={entry.imdbCode} type="button" aria-current={i === active ? "true" : undefined} onClick={() => select(i)} aria-label={`${fa ? "نمایش" : locale === "hi" ? "दिखाएँ" : "Show"} ${entry.title}`}>
            <span />
            {entry.posterUrl && <picture><source media="(min-width: 1020px)" srcSet={sizedImageUrl(entry.posterUrl, 110) ?? entry.posterUrl} />
              <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==" loading="lazy" decoding="async" fetchPriority="low" alt="" />
            </picture>}
          </button>)}</div>
          <button type="button" onClick={() => select(active + 1)} aria-label={fa ? "عنوان بعدی" : locale === "hi" ? "अगली फ़िल्म" : "Next title"}><ChevronRight size={20} /></button>
          <button type="button" onClick={() => setRotating(value => !value)} aria-pressed={rotating} aria-label={fa ? "چرخش خودکار" : locale === "hi" ? "फ़िल्में अपने आप बदलें" : "Automatic rotation"}>{rotating ? <Pause size={16} /> : <Play size={16} />}</button>
        </div>}
      </div>
    </div>
  </section>;
}

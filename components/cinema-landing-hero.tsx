"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, Film, Info, ListVideo, Pause, Play, TrendingUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { WatchTogetherLauncher } from "@/components/watch-together-launcher";
import { getDictionary, type Locale, typeLabel } from "@/lib/i18n";
import { sizedImageUrl } from "@/lib/image-url";
import { heroImageSrc } from "@/lib/hero-art";
import { localizedTitle } from "@/lib/title-display";
import { titleSynopsis } from "@/lib/title-synopsis";
import type { LandingFilmHero } from "@/lib/landing-film-hero";
import styles from "./cinema-landing-hero.module.css";
import { isAwaitingTitleLinks } from '@/lib/title-availability';

// Short summaries for featured titles whose provider copy repeats the headline.
const featureCopy: Record<string, Record<Locale, string>> = {
  tt32558705: {
    fa: "۲۴ سال پیش از ورود کتنیس به میدان، هیمیچ شانزده‌ساله باید با ۴۷ رقیب روبه‌رو شود. او تصمیم می‌گیرد بازی را به هم بزند.",
    en: "Twenty-four years before Katniss, a teenage Haymitch faces 47 rivals in the arena. He has a plan to break the Games.",
    hi: "कैटनिस से 24 साल पहले, सोलह साल के हेमिच के सामने 47 प्रतिद्वंद्वी हैं। वह इस बार खेल के नियम ही बदलना चाहता है।",
  },
  tt13918446: {
    fa: "نامه‌ای از هاگوارتز همه‌چیز را عوض می‌کند. هری، رون و هرماینی در اولین سال تحصیلشان به راز سنگ جادو پی می‌برند.",
    en: "A letter from Hogwarts changes everything. In their first year, Harry, Ron and Hermione uncover the secret of the Philosopher’s Stone.",
    hi: "हॉगवर्ट्स से आई एक चिट्ठी हैरी की दुनिया बदल देती है। पहले ही साल हैरी, रॉन और हरमायनी पारस पत्थर का रहस्य खोजते हैं।",
  },
  tt23849204: {
    fa: "مانوج در امتحان کلاس دوازدهم رد می‌شود. حالا می‌خواهد با دست خالی خودش را برای سخت‌ترین آزمون استخدامی هند آماده کند.",
    en: "After failing his final school exam, Manoj heads to Delhi with little money and a plan to pass India’s civil service exam.",
    hi: "बारहवीं में फ़ेल होने के बाद मनोज दिल्ली पहुँचता है। जेब ख़ाली है और सपना है यूपीएससी की परीक्षा पास करने का।",
  },
  "old-iranian-1348046": {
    fa: "مش حسن به شهر رفته و تنها گاو روستا مرده است. همسایه‌ها تصمیم می‌گیرند حقیقت را از او پنهان کنند.",
    en: "While Hassan is in town, his village’s only cow dies. His neighbours agree to hide the truth when he returns.",
    hi: "हसन के शहर जाते ही गाँव की इकलौती गाय मर जाती है। हसन से सच छिपाने के लिए पड़ोसी एक कहानी गढ़ते हैं।",
  },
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

const features = {
  sunrise: {
    fa: ["بازی‌های گرسنگی: طلوع روز درو", "تازه‌های سینما", "اکشن · ماجراجویی"],
    en: ["The Hunger Games: Sunrise on the Reaping", "New release", "Action · Adventure"],
    hi: ["द हंगर गेम्स: सनराइज़ ऑन द रीपिंग", "नई रिलीज़", "एक्शन · रोमांच"],
  },
  world: {
    fa: ["ادیسه", "سینمای جهان", "اکشن · ماجراجویی"],
    en: ["The Odyssey", "World cinema", "Action · Adventure"],
    hi: ["द ओडिसी", "विश्व सिनेमा", "एक्शन · रोमांच"],
  },
  premiere: {
    fa: ["هری پاتر", "سریال جدید · فصل اول", "فانتزی · ماجراجویی"],
    en: ["Harry Potter", "New series · Season 1", "Fantasy · Adventure"],
    hi: ["हैरी पॉटर", "नई सीरीज़ · सीज़न 1", "फ़ैंटेसी · रोमांच"],
  },
  india: {
    fa: ["مردود کلاس دوازدهم", "برگزیدهٔ سینمای هند", "زندگی‌نامه · درام"],
    en: ["12th Fail", "Indian cinema", "Biography · Drama"],
    hi: ["12वीं फ़ेल", "भारतीय सिनेमा", "जीवनी · ड्रामा"],
  },
  classics: {
    fa: ["گاو", "سینمای قدیم ایران", "درام"],
    en: ["The Cow", "Iranian classics", "Drama"],
    hi: ["द काउ", "ईरानी क्लासिक्स", "ड्रामा"],
  },
};

export function FilmLandingHero({ items, locale }: { items: LandingFilmHero[]; locale: Locale }) {
  const [index, setIndex] = useState(0);
  const [rotating, setRotating] = useState(true);
  const [engaged, setEngaged] = useState(false);
  const [loadedArtwork, setLoadedArtwork] = useState<ReadonlySet<string>>(() => new Set());
  const markLoaded = (url: string) => setLoadedArtwork(current => current.has(url) ? current : new Set(current).add(url));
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
  const feature = item.feature && features[item.feature][locale];
  const displayTitle = item.top250?.heading ?? feature?.[0] ?? localizedTitle(item, locale);
  const synopsis = item.top250?.synopsis ?? featureCopy[item.imdbCode]?.[locale] ?? titleSynopsis(item, locale);
  const trend = item.popularity;
  const comingSoon = isAwaitingTitleLinks(item);
  const episodes = item.type === "series" && !comingSoon;
  const episodeLabel = fa ? "قسمت‌ها" : locale === "hi" ? "एपिसोड" : "Episodes";
  const episodeHint = fa ? "قسمت‌ها و دانلود" : locale === "hi" ? "एपिसोड और डाउनलोड" : "Episodes and downloads";
  return <section className={styles.hero} data-cinema-hero data-featured-count={total} data-featured-title={item.imdbCode} dir={fa ? "rtl" : "ltr"} aria-roledescription="carousel" aria-label={fa ? "فیلم‌ها و سریال‌های منتخب" : locale === "hi" ? "चुनिंदा फ़िल्में और सीरीज़" : "Featured films and series"}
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
      {items.map((entry, position) => <div key={entry.imdbCode} data-hero-slide={entry.imdbCode}
        data-feature={entry.top250 ? "top250" : entry.feature} className={`${styles.slide} ${position === active ? styles.active : ""}`}>
        {(position === active || (visible && loadedArtwork.has(item.imdbCode) && position === (active + 1) % total)) && <picture>
          {!entry.feature && !entry.top250 && entry.posterUrl && <source media="(max-width: 600px)" srcSet={sizedImageUrl(entry.posterUrl, 780) ?? entry.posterUrl} />}
          <img src={entry.backdropUrl ? heroImageSrc(entry.backdropUrl, 1920) : undefined} alt="" loading={position === active ? "eager" : "lazy"} fetchPriority={position === active ? "high" : "low"} decoding="async" onLoad={() => markLoaded(entry.imdbCode)} onError={() => markLoaded(entry.imdbCode)} />
        </picture>}
      </div>)}
    </div>
    <div className={styles.snow} aria-hidden="true" />
    <div className={styles.content}>
      <div className={styles.copy} aria-live={rotating ? "off" : "polite"} aria-atomic="true">
        {item.top250 ? <a className={styles.eyebrow} href="https://www.imdb.com/chart/top/?view=grid" rel="noreferrer" target="_blank">
          <Film size={16} aria-hidden /><bdi dir="ltr">IMDb Top 250 · #{item.top250.rank}</bdi>
          <time dateTime={item.top250.reviewedOn} dir="ltr">{item.top250.reviewedOn}</time>
        </a> : feature ? <span className={styles.eyebrow}><Film size={16} aria-hidden />{feature[1]}</span> :
          <span className={styles.eyebrow}><TrendingUp size={16} />{trend ? (trend.current ? (fa ? "ترند روز IMDb" : locale === "hi" ? "आज IMDb पर ट्रेंडिंग" : "Trending today on IMDb") : (fa ? "آخرین ترند ثبت‌شدهٔ IMDb" : locale === "hi" ? "IMDb की ताज़ा रैंकिंग" : "Latest recorded IMDb trend")) : (fa ? "برای تماشای بعدی شما" : locale === "hi" ? "आपके लिए ख़ास" : "Your next great watch")}</span>}
        <h2 dir="auto" className={item.top250 || item.feature === "sunrise" ? styles.chartTitle : undefined}>{displayTitle}</h2>
        {comingSoon && <p className="coming-soon-notice">{fa ? 'به‌زودی · لینک نسخهٔ کامل هنوز در سرونما موجود نیست' : locale === "hi" ? "जल्द आ रही है · पूरी फ़िल्म के लिंक अभी उपलब्ध नहीं हैं" : 'Coming soon · Full-release links are not available yet'}</p>}
        <div className={styles.meta}>
          {!!item.imdbRating && <b dir="ltr">IMDb {item.imdbRating.toFixed(1)}</b>}
          <span>{item.year}</span><span>{typeLabel(item.type, locale)}</span>
          {item.top250 && item.imdbVotes ? <span>{item.imdbVotes.toLocaleString(locale)} {fa ? "رأی" : locale === "hi" ? "वोट" : "votes"}</span>
            : <span>{feature?.[2] ?? item.genres.slice(0, 2).join(" · ")}</span>}
        </div>
        {synopsis && <p className={styles.overview} dir="auto">{synopsis}</p>}
        <div className={styles.actions} data-hero-actions data-coming-soon={comingSoon}>
          {episodes ? <Link className={styles.play} href={`/${item.imdbCode}#downloads`} title={episodeHint}><ListVideo size={22} aria-hidden />{episodeLabel}</Link> :
            <Link className={styles.play} href={!comingSoon ? `/watch/${item.imdbCode}` : `/${item.imdbCode}`}><Play size={22} fill="currentColor" />{!comingSoon ? t.common.playOnline : t.common.details}</Link>}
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
          <div className={styles.dots}>{items.map((entry, i) => <button key={entry.imdbCode} type="button" aria-current={i === active ? "true" : undefined} onClick={() => select(i)} aria-label={`${fa ? "نمایش" : locale === "hi" ? "दिखाएँ" : "Show"} ${entry.feature ? features[entry.feature][locale][0] : entry.top250?.heading ?? localizedTitle(entry, locale)}`}>
            <span />
            {loadedArtwork.size > 0 && entry.posterUrl && <picture><source media="(min-width: 1150px)" srcSet={sizedImageUrl(entry.posterUrl, 110) ?? entry.posterUrl} />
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

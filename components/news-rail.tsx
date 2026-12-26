import Link from "next/link";
import { FilmRail } from "./poster-rail-controls";
import { DEFAULT_LOCALE, getDictionary, type Locale } from "@/lib/i18n";
import { sizedImageUrl } from "@/lib/image-url";
import type { VodNewsItem, VodNewsPayload } from "@/lib/news";

export function NewsRail({ items, daily, locale = DEFAULT_LOCALE }: { items: VodNewsItem[]; daily?: VodNewsPayload["daily"]; locale?: Locale }) {
  if (!items.length) return null;
  const t = getDictionary(locale);

  return (
    <section className="section news-section" id="daily-news">
      <div className="section-head news-head">
        <div>
          <p className="label">{t.common.featured}</p>
          <h2>{t.home.newsTitle}</h2>
          <p className="muted">{locale === "fa" ? "تازه‌های سینمای ایران، گیشه و اکران؛ با تاریخ و لینک منبع" : locale === "hi" ? "ईरानी सिनेमा, बॉक्स ऑफ़िस और नई रिलीज़ की ख़बरें" : "Iranian cinema, box office and releases — dated and sourced"}</p>
          {daily && <small className="muted">{locale === "fa" ? `انتخاب روزانه: ${daily.count.toLocaleString('fa-IR')} از ۱۰ خبر · آخرین بررسی ${formatDate(daily.checkedAt, locale)}` : locale === "hi" ? `आज की पसंद · ${daily.count}/10 · आखिरी जाँच ${formatDate(daily.checkedAt, locale)}` : `Daily selection: ${daily.count}/10 · Last checked ${formatDate(daily.checkedAt, locale)}`}</small>}
        </div>
        <Link className="view-all" href="/mag#daily-news">
          {t.common.viewAll}
        </Link>
      </div>

      <Link className="view-all" href="/mag#iran-box-office">{locale === "fa" ? "جدول گیشه، تغییر فروش روزانه و قیمت بلیت در مجله ←" : locale === "hi" ? "बॉक्स ऑफ़िस, रोज़ के आँकड़े और टिकट के दाम पत्रिका में देखें →" : "Box office, daily changes and ticket prices in the magazine →"}</Link>
      <FilmRail className="news-rail" label={t.home.newsTitle} locale={locale}>
        {items.slice(0, 10).map((item, index) => {
          const content = <>
            {item.imageUrl && (
              <img
                className="news-card-backdrop"
                src={sizedImageUrl(item.imageUrl, 720) ?? item.imageUrl}
                alt=""
                loading="lazy"
                decoding="async"
              />
            )}
            <span className="news-index">{String(index + 1).padStart(2, "0")}</span>
            <span className="news-meta">
              <span>{labelForCategory(item.category, locale)}</span>
              <i />
              <span>{formatDate(item.publishedAt, locale)}</span>
            </span>
            <strong>{item.title}</strong>
            <span className="news-summary">{item.summary}</span>
            <span className="news-foot">
              <span>{item.source}</span>
              <span>{item.tags.slice(0, 3).join(" / ")}</span>
            </span>
          </>;
          if (item.url.startsWith("/")) {
            return <Link key={item.id} className={`news-card news-card-${index % 3}`} href={item.url}>{content}</Link>;
          }
          return <a key={item.id} className={`news-card news-card-${index % 3}`} href={item.url} target="_blank" rel="noreferrer">{content}</a>;
        })}
      </FilmRail>
    </section>
  );
}

function labelForCategory(category: VodNewsItem["category"], locale: Locale) {
  if (locale === "hi") return ({ episodes: "सीरीज़", animation: "ऐनिमेशन", festival: "फ़िल्म समारोह", industry: "सिनेमा और बॉक्स ऑफ़िस", imdb: "IMDb", release: "रिलीज़" })[category];
  if (locale === "fa") return ({ episodes: "سریال", animation: "انیمیشن", festival: "جشنواره", industry: "گیشه و سینما", imdb: "IMDb", release: "اکران و انتشار" })[category];
  if (category === "episodes") return "Episodes";
  if (category === "animation") return "Animation";
  if (category === "festival") return "Festival";
  if (category === "industry") return "Industry";
  if (category === "imdb") return "IMDb";
  return "Release";
}

function formatDate(value: string, locale: Locale) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : locale === "hi" ? "hi-IN" : "en-US", {
    month: "short",
    day: "numeric",
    timeZone: "Asia/Tehran",
  }).format(date);
}

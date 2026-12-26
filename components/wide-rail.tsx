"use client";

import Link from "next/link";
import { FilmRail } from "./poster-rail-controls";
import { useEffect, useState } from "react";
import { getDictionary, type Locale } from "@/lib/i18n";
import { sizedImageUrl } from "@/lib/image-url";
import { localizedTitle } from "@/lib/title-display";
import type { VodCard } from "@/lib/types";

export function WideRail({ items, locale }: { items: VodCard[]; locale: Locale }) {
  const t = getDictionary(locale);
  // The server and the first client render must use the same order. Randomize
  // only after hydration, via the existing timer, not during initialization.
  const [order, setOrder] = useState(items);
  const [seconds, setSeconds] = useState(10);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((value) => {
      if (value <= 1) { setOrder((current) => shuffle(current)); return 10; }
      return value - 1;
    }), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!order.length) return null;
  return <section className="section wide-rail-section">
    <div className="section-head"><div><h2>{t.home.wideTitle}</h2><p className="muted">{t.home.wideSubtitle}</p></div><div className="wide-rail-tools"><span className="wide-countdown" aria-label={`Next shuffle in ${seconds} seconds`}><span>{seconds}</span></span><Link className="view-all" href="/browse?collection=wide">{t.common.viewAll}</Link></div></div>
    <FilmRail className="wide-rail" locale={locale} label={t.home.wideTitle}>{order.slice(0, 6).map((item, index) => <Link key={item.imdbCode} className={`wide-card wide-card-${index % 3}`} href={`/${item.imdbCode}`} style={item.backdropUrl ? { backgroundImage: `url(${sizedImageUrl(item.backdropUrl, 720)})` } : undefined}><span className="rating">{item.imdbRating ? `IMDb ${item.imdbRating.toFixed(1)}` : item.year ?? t.common.movie}</span><span className="wide-copy"><strong>{localizedTitle(item, locale)}</strong><small>{[item.year, item.genres.slice(0, 2).join(" / ")].filter(Boolean).join(" / ")}</small><em>{t.home.wideAction}</em></span></Link>)}</FilmRail>
  </section>;
}

function shuffle(items: VodCard[]) { return [...items].sort(() => Math.random() - 0.5); }

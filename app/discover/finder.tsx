"use client";

import Link from "next/link";
import Form from "next/form";
import Image from "next/image";
import { Clapperboard, Tv, Music2, Sparkles, ArrowRight, ArrowLeft, Search, CirclePlus } from "lucide-react";
import { useEffect, useState } from "react";
import { discoverKinds, discoveryPrompts, searchActionHref, type DiscoverKind } from "@/lib/discover-links";
import type { Locale } from "@/lib/i18n";
import { CinemaLoader } from "@/components/cinema-loader";
import { torrentSearchHref } from "@/lib/torrent-links";
import styles from "./finder.module.css";

type Item = { kind: Exclude<DiscoverKind, "all">; title: string; href: string; image: string | null; subtitle: string; reason: string };
const symbols = { film: Clapperboard, series: Tv, music: Music2 };

export function Finder({ locale, query, kind }: { locale: Locale; query: string; kind: DiscoverKind }) {
  const fa = locale === "fa";
  const Arrow = fa ? ArrowLeft : ArrowRight;
  const hi = locale === "hi";
  const labels = hi ? { all: "सभी", film: "फ़िल्में", series: "सीरीज़", music: "संगीत" } : fa ? { all: "همه", film: "فیلم", series: "سریال", music: "موسیقی" }
    : { all: "All", film: "Films", series: "Series", music: "Music" };
  const [input, setInput] = useState(query);
  const [results, setResults] = useState<Item[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort("timeout"), 18000);
    const params = new URLSearchParams({ q:query, locale, kind });
    fetch("/api/discover?" + params, { signal:controller.signal })
      .then(async res => {
        if (!res.ok) throw Error();
        const body = await res.json();
        if (!Array.isArray(body.items)) throw Error();
        if (!controller.signal.aborted) setResults(body.items);
      })
      .catch(() => { if (controller.signal.reason !== "left") setError(true); })
      .finally(() => window.clearTimeout(timer));
    return () => { window.clearTimeout(timer); controller.abort("left"); };
  }, [query, kind, locale, attempt]);

  const showExamples = query.length < 2 || !results?.length && (error || results !== null);
  const example = discoveryPrompts.find(item => item.kind === kind) ?? discoveryPrompts[0];
  const regular = kind === "music" ? "/music" : "/browse";
  const torrent = kind !== "music" && torrentSearchHref(input);
  const regularParams = new URLSearchParams({ q:query });
  if (kind === "series" || kind === "film") regularParams.set("type", kind === "film" ? "movie" : kind);
  return <section className={styles.inner}>
    <span className={styles.tag}><Sparkles size={18} aria-hidden/>{fa ? "جستجوی توصیفی" : hi ? "कहानी से खोजें" : "Search by description"}</span>
    <h1>{fa ? "چی یادت مونده؟" : hi ? "आपको क्या याद है?" : "What do you remember?"}</h1>
    <p>{fa ? "یک صحنه، بخشی از داستان یا حال‌وهوای آهنگ را به فارسی یا انگلیسی بنویس." : hi ? "कोई दृश्य, कहानी या गाने का मिज़ाज बताइए।" : "Describe a scene, a plot or a song’s mood in English or Persian."}</p>
    <Form role="search" data-search-surface="" action="/discover" prefetch={false} className={styles.search}>
      <input name="q" type="search" dir="auto" maxLength={160} minLength={2} required value={input} enterKeyHint="search"
        onChange={e => setInput(e.target.value)} aria-label={fa ? "توضیح اثر" : hi ? "कहानी या दृश्य बताएँ" : "Describe a title"}
        placeholder={example.hint[locale]} />
      {kind !== "all" && <input type="hidden" name="kind" value={kind} />}
      <button><Search size={19} aria-hidden />{fa ? "بگرد" : hi ? "खोजें" : "Find"}</button>
    </Form>
    <nav className={styles.tabs} aria-label={fa ? "نوع اثر" : hi ? "श्रेणी" : "Media type"}>
      {discoverKinds.map(value => <Link key={value} href={searchActionHref("/discover",input,value)}
        aria-current={kind === value ? "page" : undefined} prefetch={false}>{labels[value]}</Link>)}
    </nav>
    <div role="status" aria-live="polite">
      {error ? <p>{fa ? "جستجو انجام نشد." : hi ? "खोज पूरी नहीं हुई।" : "Search was interrupted."} <button className={styles.retry}
        onClick={()=>{setError(false);setAttempt(n=>n+1);}}>{fa ? "تلاش دوباره" : hi ? "फिर कोशिश करें" : "Retry"}</button></p>
        : query.length >= 2 && (results === null ? <CinemaLoader label={fa ? "در حال جستجو" : hi ? "खोज जारी है" : "Searching"} />
        : <p>{results.length ? (fa ? "نزدیک‌ترین نتیجه‌ها از آرشیو سرونما" : hi ? "मिलते-जुलते नतीजे" : "Closest matches in SarvNema")
        : (fa ? "نتیجهٔ نزدیکی پیدا نشد. با یک سرنخ کوتاه‌تر، مثل این نمونه‌ها، امتحان کن." : hi ? "कोई नतीजा नहीं मिला। छोटे वाक्य से कोशिश करें।" : "No close matches. Try a shorter clue like one of these.")}</p>)}
    </div>
    {showExamples && <div className={styles.examples}>
      {discoveryPrompts.map(example => {
        const Icon = symbols[example.kind];
        return <Link key={example.kind} href={searchActionHref("/discover",example[locale],example.kind)} prefetch={false}>
          <Icon size={23} aria-hidden/><span>{example[locale]}</span><Arrow size={18} aria-hidden/>
        </Link>;
      })}
    </div>}
    {results && results.length > 0 && <div className={styles.grid}>
      {results.map(item => {
        const Icon = symbols[item.kind];
        return <Link key={item.href} href={item.href} prefetch={false} className={styles.card}>
          <div className={styles.art} data-kind={item.kind}>
            <Icon size={25} aria-hidden />
            {item.image && <Image unoptimized width={110} height={158} src={item.image} alt=""
              onError={event=> { event.currentTarget.hidden = true; }} />}
          </div>
          <div className={styles.copy}>
            <small><Icon size={14} aria-hidden/>{labels[item.kind]}</small>
            <strong dir="auto">{item.title}</strong>
            {item.subtitle && <span dir="auto">{item.subtitle}</span>}
            <p>{item.reason}</p>
          </div>
        </Link>;
      })}
    </div>}
    <div className={styles.fallback}>
      {query && <Link href={regular + "?" + regularParams} prefetch={false}><Search size={16} aria-hidden/>{fa ? "جستجو با نام" : hi ? "नाम से खोजें" : "Search by name"}</Link>}
      {torrent && <Link href={torrent} prefetch={false}>
        {fa ? "تورنت در EXT.to" : hi ? "EXT.to पर टॉरेंट" : "EXT.to torrents"}
      </Link>}
      <Link href={searchActionHref("/request",input,kind)} prefetch={false}>
        <CirclePlus size={17} aria-hidden/>{fa ? "درخواست افزودن به آرشیو" : hi ? "अपनी पसंद का अनुरोध करें" : "Request an addition"}
      </Link>
    </div>
  </section>;
}

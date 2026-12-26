import Link from "next/link";
import { CirclePlus, Sparkles } from "lucide-react";
import { searchActionHref } from "@/lib/discover-links";
import { torrentSearchHref } from "@/lib/torrent-links";
import type { Locale } from "@/lib/i18n";
import styles from "./search-actions.module.css";

export function SearchActions({ locale, query, kind, onNavigate, compact = false }: {
  locale: Locale; query?: string; kind?: string; onNavigate?: () => void; compact?: boolean;
}) {
  const fa = locale === "fa";
  const torrents = kind !== "music" && torrentSearchHref(query);
  return <div className={styles.actions} data-compact={compact} dir={fa ? "rtl" : "ltr"}>
    {!compact && query?.trim() && <span>{fa ? "پیدایش نکردی؟" : locale === "hi" ? "नहीं मिला?" : "Can't find it?"}</span>}
    <Link prefetch={false} href={searchActionHref("/discover", query, kind)} onClick={onNavigate}>
      <Sparkles size={16} aria-hidden />{fa ? "جستجوی توصیفی" : locale === "hi" ? "विवरण से खोजें" : "Describe it"}
    </Link>
    {torrents && <Link prefetch={false} href={torrents} onClick={onNavigate} dir="ltr"
      aria-label={fa ? "جستجوی تورنت در سرونما و EXT.to" : locale === "hi" ? "SarvNema और EXT.to पर टॉरेंट खोजें" : "Find torrents on SarvNema and EXT.to"}>
      EXT.to
    </Link>}
    <Link prefetch={false} href={searchActionHref("/request", query, kind)} onClick={onNavigate}>
      <CirclePlus size={16} aria-hidden />{fa ? "درخواست اثر" : locale === "hi" ? "फ़रमाइश करें" : "Request a title"}
    </Link>
  </div>;
}

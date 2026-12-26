"use client";

import { Film, Grid2X2, Music2, Search, Tv } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ResponsiveDialog } from "./responsive-dialog";
import { SearchActions } from "./search-actions";
import { SearchSuggest } from "./search-suggest";
import {SearchStart} from './search-start';
import type { Locale } from "@/lib/i18n";
import { isDescriptionPrompt, searchActionHref } from "@/lib/discover-links";
import { torrentSearchHref } from "@/lib/torrent-links";
import styles from "./discovery-search.module.css";

type Category = "all" | "movie" | "series" | "music";

export function LandingSearchLauncher({ locale, className, text }: { locale: Locale; className?: string; text?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key !== "/" || event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox]')) return;
      if (!trigger.current?.getClientRects().length || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      trigger.current.focus({ preventScroll: true });
      setOpen(true);
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  const label = locale === "fa" ? "جستجو" : locale === "hi" ? "खोजें" : "Search";
  return <><button ref={trigger} className={[styles.trigger, className].filter(Boolean).join(" ")} type="button" aria-label={label} title={label} aria-keyshortcuts="/" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><Search size={22} aria-hidden="true" />{text}</button>{open && <DiscoverySearchDialog locale={locale} onClose={() => setOpen(false)} />}</>;
}

export function DiscoverySearchDialog({ locale, onClose, initialCategory = "all" }: { locale: Locale; onClose: () => void; initialCategory?: Category }) {
  const [category, setCategory] = useState<Category>(initialCategory);
  const [query, setQuery] = useState("");
  const [exampleVersion, setExampleVersion] = useState(0);
  const [exactArtist,setExactArtist] = useState<string|null>(null);
  const router = useRouter();
  const fa = locale === "fa", music = category === "music";
  const options = [{ id: "all", label: fa ? "همه" : locale === "hi" ? "सभी" : "All", icon: Grid2X2 }, { id: "movie", label: fa ? "فیلم" : locale === "hi" ? "फ़िल्में" : "Films", icon: Film }, { id: "series", label: fa ? "سریال" : locale === "hi" ? "सीरीज़" : "Series", icon: Tv }, { id: "music", label: fa ? "موسیقی" : locale === "hi" ? "संगीत" : "Music", icon: Music2 }] as const;
  const browseHref = exactArtist && (music || category==='all') ? exactArtist : `${music ? "/music" : "/browse"}?q=${encodeURIComponent(query.trim())}${category === "movie" || category === "series" ? `&type=${category}` : ""}`;
  const categories = <div className={styles.categories} role="group" aria-label={fa ? "نوع محتوا" : locale === "hi" ? "किस तरह की सामग्री" : "Content type"}>{options.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-pressed={category === id} onClick={() => {setCategory(id);setExactArtist(null);}}><Icon size={20} /><span>{label}</span></button>)}</div>;
  return <ResponsiveDialog className={styles.dialog} open onClose={onClose} initialFocus="input[role=combobox]" title={fa ? "جست‌وجوی سرونما" : locale === "hi" ? "SarvNema पर खोजें" : "Search SarvNema"} description={fa ? "اسمش یادت نیست؟ یک صحنه یا حال‌وهوای آهنگ را توصیف کن." : locale === "hi" ? "नाम याद नहीं? किसी सीन या गाने के मूड के बारे में लिखें।" : "Forgot the title? Describe a scene or a song’s mood."} dir={fa ? "rtl" : "ltr"} closeLabel={fa ? "بستن جستجو" : locale === "hi" ? "खोज बंद करें" : "Close search"} theme={music ? "music" : "cinema"}>
    <div className={styles.search} data-discovery-search data-searching={query.trim().length >= 2}>
      <form role="search" action={music ? "/music" : "/browse"} onSubmit={event => {
        event.preventDefault();
        const describe = !exactArtist && isDescriptionPrompt(query);
        const torrent = !music && torrentSearchHref(query, true);
        router.push(torrent || (describe ? searchActionHref("/discover", query, category) : browseHref));
        onClose();
      }}>
        <SearchSuggest key={`${category}:${exampleVersion}`} filters={categories} defaultValue={query} onQueryChange={setQuery} onNavigate={onClose} onExactArtist={setExactArtist} contained locale={locale} fixedKind={category === "movie" || category === "series" ? category : "all"} includeMusic={category === "all"} endpoint={music ? "/api/music/search" : "/api/suggest"} placeholder={fa ? (music ? "نام آهنگ، خواننده یا آلبوم…" : "نام فیلم، سریال یا خواننده…") : locale === "hi" ? (music ? "गाना, कलाकार या एल्बम…" : "फ़िल्म, सीरीज़ या कलाकार…") : music ? "Song, artist or album…" : "Film, series or artist…"} hrefForItem={music ? item => `/music/${item.imdbCode}` : undefined} viewAllHref={music ? q => `/music?q=${encodeURIComponent(q)}` : undefined} maxItems={16} />
        {query.trim().length < 2 && <SearchStart locale={locale} music={music} onSelect={value=>{setQuery(value);setExampleVersion(version=>version+1);}}/>}
      </form>
      <SearchActions compact locale={locale} kind={category} query={query} onNavigate={onClose} />
    </div>
  </ResponsiveDialog>;
}

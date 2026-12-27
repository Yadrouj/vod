"use client";

import { ArrowUpRight, LoaderCircle, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DEFAULT_LOCALE, getDictionary, type Locale, typeLabel } from "@/lib/i18n";
import { sizedImageUrl } from "@/lib/image-url";
import type { SearchKind } from "@/lib/vod-search-order";
import { archiveFilters, archiveSearchHref } from "@/lib/browse-search";
import { VoiceSearch } from "./voice-search";
import { SearchCorrections } from "./search-corrections";
import styles from "./search-suggest.module.css";
import surface from './discovery-search.module.css';
import {ResponsiveDialog} from './responsive-dialog';
import { SearchActions } from "./search-actions";
import {SearchStart} from './search-start';
import {SearchHistory, rememberSearch} from './search-history';
import { mergeDiscoverySuggestions, type SearchSuggestion as Suggestion, type SuggestResponse } from '@/lib/discovery-search-results';

const recentSuggestions = new Map<string,{data:SuggestResponse;expires:number}>();

export function SearchSuggest({
  name = "q",
  defaultValue = "",
  placeholder = "Search films, series, IMDb ID...",
  locale = DEFAULT_LOCALE,
  endpoint = "/api/suggest",
  hrefForItem = (item) => `/${item.imdbCode}`,
  viewAllHref = (query) => `/browse?q=${encodeURIComponent(query)}`,
  portal = false,
  maxItems = 14,
  fixedKind,
  archiveQuery,
  contained = false,
  includeMusic = false,
  onQueryChange,
  onNavigate,
  onExactArtist,
  filters,
}: {
  name?: string;
  defaultValue?: string;
  placeholder?: string;
  locale?: Locale;
  endpoint?: string;
  hrefForItem?: (item: Suggestion) => string;
  viewAllHref?: (query: string) => string;
  portal?: boolean;
  maxItems?: number;
  fixedKind?: SearchKind;
  archiveQuery?: string;
  contained?: boolean;
  includeMusic?: boolean;
  onQueryChange?: (query: string) => void;
  onNavigate?: () => void;
  onExactArtist?: (href:string|null) => void;
  filters?: ReactNode;
}) {
  const [query, setQuery] = useState(defaultValue);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [mobileExpanded,setMobileExpanded]=useState(false);
  const originalForm=useRef<HTMLFormElement|null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState("");
  const [corrections, setCorrections] = useState<string[]>([]);
  const [matchedQuery, setMatchedQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [kind, setKind] = useState<SearchKind>(() => {
    const type = new URLSearchParams(archiveQuery).get("type");
    return type === "movie" || type === "series" ? type : "all";
  });
  const [scope, setScope] = useState(() => archiveFilters(new URLSearchParams(archiveQuery)).toString());
  useEffect(() => {
    if (archiveQuery === undefined) return;
    const form = inputRef.current?.form;
    if (!form) return;
    const sync = () => {
      const data = new FormData(form);
      const type = data.get("type");
      setKind(type === "movie" || type === "series" ? type : "all");
      setScope(archiveFilters(data).toString());
    };
    form.addEventListener("change", sync);
    return () => form.removeEventListener("change", sync);
  }, [archiveQuery]);
  function chooseKind(value: SearchKind) {
    if (archiveQuery !== undefined) {
      const form = mobileExpanded ? originalForm.current : inputRef.current?.form;
      const select = form?.elements.namedItem("type");
      if (select instanceof HTMLSelectElement) select.value = value;
    }
    setKind(value);
  }
  const cinemaSearch = endpoint.split("?")[0] === "/api/suggest";
  const effectiveKind = fixedKind ?? kind;
  const boxRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const keyboardSelection = useRef(false);
  const listId = useId();
  const router = useRouter();
  const t = getDictionary(locale);
  const searchable = query.trim().length >= 2;
  const menuOpen = open && searchable;
  const anchored=portal&&!mobileExpanded;
  const visibleItems = items.slice(0, maxItems);
  const exactArtist=visibleItems.find(item=>item.type==='artist' && item.exactMatch);
  const onlyMusicMatches = includeMusic && visibleItems.length > 0 && visibleItems.every(item => item.type === "artist" || item.type === "Album" || item.type === "Track" || item.type === "Music video");
  const [portalPosition, setPortalPosition] = useState<CSSProperties | null>(null);
  useLayoutEffect(()=>{
    // The SSR input is already usable while its JS downloads. React preserves
    // its dirty DOM value on hydration, but a later controlled render would
    // replace it with defaultValue unless we adopt that first, unhandled input.
    const value=inputRef.current?.value;
    let mounted=true;
    if(value!==undefined && value!==defaultValue) queueMicrotask(()=>{
      if(!mounted)return;
      const searchable=value.trim().length>=2;
      setQuery(value);setOpen(searchable);setLoading(searchable);
      onQueryChange?.(value);
    });
    return()=>{mounted=false;};
  },[defaultValue,onQueryChange]);
  useEffect(() => {
    const form = inputRef.current?.form;
    const submitted = () => rememberSearch(inputRef.current?.value || '');
    form?.addEventListener('submit', submitted);
    return () => form?.removeEventListener('submit', submitted);
  }, [mobileExpanded]);
  useEffect(()=>{
    if(contained||mobileExpanded)return;
    const media=matchMedia('(max-width: 760px), (pointer: coarse) and (max-height: 600px)');
    const expand=()=>{if(media.matches&&inputRef.current===document.activeElement){originalForm.current=inputRef.current?.form??null;setMobileExpanded(true);}};
    media.addEventListener('change',expand);
    // A tap can focus the server-rendered field before hydration attaches its
    // onFocus handler. Honor that first tap once the component becomes ready.
    queueMicrotask(expand);
    return ()=>media.removeEventListener('change',expand);
  },[contained,mobileExpanded]);
  const copy = locale === "fa"
    ? {
        close: "بستن جستجو",
        clear: "پاک کردن",
        heading: "نتیجه‌های پیشنهادی",
        order: cinemaSearch ? "نزدیکی نام · امتیاز IMDb · سال ساخت" : "خواننده‌ها و آثار · مرتبط‌ترین‌ها",
        empty: "یک بخش دیگر از نام، نام انگلیسی یا کد IMDb را امتحان کن.",
        hint: "نام فیلم، سریال یا کد IMDb را بنویس",
        viewAll: includeMusic ? "همهٔ نتایج فیلم و سریال" : "دیدن همه نتیجه‌ها",
      }
    : locale === "hi" ? {
        close: "खोज बंद करें",
        clear: "साफ़ करें",
        heading: "सबसे सटीक नतीजे",
        order: cinemaSearch ? "नाम · IMDb · रिलीज़ का साल" : "कलाकार और गाने · सबसे सटीक नतीजे",
        empty: "नाम का कोई और हिस्सा, अंग्रेज़ी में नाम या IMDb आईडी आज़माएँ।",
        hint: "फ़िल्म, सीरीज़ या IMDb आईडी से खोजें",
        viewAll: includeMusic ? "फ़िल्मों और सीरीज़ के सभी नतीजे" : "सभी नतीजे देखें",
      }
    : {
        close: "Close search",
        clear: "Clear",
        heading: "Best matches",
        order: cinemaSearch ? "Title match · IMDb · release year" : "Artists & tracks · best matches",
        empty: "Try another part of the name, an English title or an IMDb ID.",
        hint: "Search by title, series or IMDb ID",
        viewAll: includeMusic ? "All film & series results" : "View all results",
      };

  useEffect(() => {
    if (!menuOpen) return;

    const controller = new AbortController();
    const key=JSON.stringify([query.trim(),endpoint,effectiveKind,includeMusic,maxItems,locale,scope]);
    function display(data: SuggestResponse, pending=false, reset=true) {
      if(controller.signal.aborted) return;
      setFailure(""); setCorrections(data.corrections ?? []); setMatchedQuery(data.matchedQuery ?? "");
      setItems([...(data.artists ?? []), ...(data.items ?? [])]);
      onExactArtist?.(data.artists?.find(a=>a.exactMatch)?.href ?? null);
      if(reset) setActiveIndex(-1);
      setLoading(pending && !data.items?.length && !data.artists?.length);
    }
    const cached=recentSuggestions.get(key);
    if(cached && cached.expires>Date.now()){ display(cached.data); return; }
    function remember(data:SuggestResponse){
      recentSuggestions.delete(key);
      recentSuggestions.set(key,{data,expires:Date.now()+60_000});
      if(recentSuggestions.size>64) recentSuggestions.delete(recentSuggestions.keys().next().value!);
    }
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({
        q: query.trim(),
        limit: String(maxItems),
        suggest: "spelling-v4",
      });
      if (cinemaSearch) {
        for (const [key, value] of new URLSearchParams(scope)) params.set(key, value);
        params.set("type", effectiveKind);
        // Keep old grouped responses in browser/edge caches off the new URL.
        params.set("sort", "title-imdb-year-v2");
      }
      if (endpoint.split("?")[0] === "/api/music/search") params.set("includeArtists", "1");
      if (endpoint.split("?")[0] === "/api/music/search") params.set("identities", "credits-v3");
      const request = (url: string) => fetch(url, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]) }).then(res => {
          if (!res.ok) throw new Error(`Suggest ${res.status}`);
          return res.json() as Promise<SuggestResponse>;
      });
      const mainRequest = request(`${endpoint}${endpoint.includes("?") ? "&" : "?"}${params.toString()}`);
      const fail = (error: unknown) => {
          if (controller.signal.aborted) return;
          setFailure(error instanceof Error && /429|503/.test(error.message)
            ? (locale === "fa" ? "درخواست‌ها زیاد است؛ چند لحظه دیگر جستجو کنید." : locale === "hi" ? "अभी बहुत सी खोजें हो रही हैं। थोड़ी देर में फिर कोशिश करें।" : "Search is busy. Please try again shortly.")
            : (locale === "fa" ? "جستجو دریافت نشد؛ اتصال را بررسی و دوباره تلاش کنید." : locale === "hi" ? "खोज उपलब्ध नहीं है। इंटरनेट कनेक्शन जाँचें और फिर कोशिश करें।" : "Search unavailable. Check your connection and try again."));
          setItems([]);
          setCorrections([]); setMatchedQuery("");
          setLoading(false);
          setOpen(true);
      };
      if (includeMusic) {
        let cinema: SuggestResponse | null = null, music: SuggestResponse | null = null, settled = 0;
        const publish = (resetSelection = true) => {
          if (!cinema && !music) return;
          const merged = mergeDiscoverySuggestions(cinema,music);
          display(merged, settled < 2, resetSelection);
          if(cinema && music && !controller.signal.aborted) remember(merged);
        };
        // Film results never wait for a slower, optional music lookup.
        const cinemaRequest = mainRequest.then(data => { cinema = data; settled++; publish(); }, error => { settled++; publish(); throw error; });
        const musicRequest = request(`/api/music/search?q=${encodeURIComponent(query.trim())}&limit=6&includeArtists=1&identities=credits-v3`)
          .then(data => { music = data; settled++; publish(!cinema); }, error => { settled++; publish(false); throw error; });
        void Promise.allSettled([cinemaRequest, musicRequest]).then(results => {
          if (results[0].status === "rejected" && results[1].status === "rejected") fail(results[0].reason);
        });
      } else {
        void mainRequest.then(data => {if(!controller.signal.aborted){remember(data);display(data);}}).catch(fail);
      }
    }, 120);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [cinemaSearch, endpoint, effectiveKind, includeMusic, locale, maxItems, query, menuOpen, onExactArtist, scope]);

  useLayoutEffect(() => {
    if (activeIndex < 0 || !keyboardSelection.current) return;
    const list = document.getElementById(listId);
    const row = document.getElementById(`${listId}-${activeIndex}`);
    if (!list || !row) return;
    // Only reveal the selected option inside its list. Moving an ancestor
    // here can scroll the page and shift the input while the user types.
    const bounds = list.getBoundingClientRect(), item = row.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  }, [activeIndex, listId]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if(contained||mobileExpanded)return;
      const target = event.target as Node;
      if (!boxRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [contained,mobileExpanded]);

  useEffect(() => {
    if (!menuOpen || anchored || contained || mobileExpanded) return;
    document.documentElement.classList.add("mobile-search-open");
    return () => document.documentElement.classList.remove("mobile-search-open");
  }, [menuOpen, anchored, contained, mobileExpanded]);

  useLayoutEffect(() => {
    if (!menuOpen || anchored || contained || mobileExpanded) return;
    const viewport = window.visualViewport;
    const place = () => {
      const box = boxRef.current;
      box?.style.setProperty("--search-height", `${viewport?.height ?? innerHeight}px`);
      box?.style.setProperty("--search-top", `${viewport?.offsetTop ?? 0}px`);
      box?.style.setProperty("--search-left", `${viewport?.offsetLeft ?? 0}px`);
      box?.style.setProperty("--search-width", `${viewport?.width ?? innerWidth}px`);
    };
    place();
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    window.addEventListener("resize", place);
    return () => {
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [menuOpen, anchored, contained, mobileExpanded]);

  useLayoutEffect(() => {
    if (!menuOpen || !anchored) return;

    const updatePosition = (event?: Event) => {
      if (event?.target instanceof Node && menuRef.current?.contains(event.target)) return;
      const field = inputRef.current;
      const anchor = (field?.closest("form.film-landing-search, form.music-landing-search") ?? field?.closest(".suggest-input-shell"))?.getBoundingClientRect();
      if (!anchor) return;
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const bottom = (viewport?.height ?? window.innerHeight) + top;
      const below = bottom - anchor.bottom - 16;
      const above = anchor.top - top - 16;
      const flip = below < 320 && above > below;
      setPortalPosition({
        top: `${Math.round(flip ? anchor.top - 8 : anchor.bottom + 8)}px`,
        transform: flip ? "translateY(-100%)" : undefined,
        visibility: anchor.bottom <= top || anchor.top >= bottom ? "hidden" : undefined,
        left: `${Math.max(8, Math.round(anchor.left))}px`,
        width: `${Math.min(Math.round(anchor.width), window.innerWidth - 16)}px`,
        maxHeight: `${Math.max(0, Math.min(600, flip ? above : below))}px`,
      });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.visualViewport?.addEventListener("resize", updatePosition);
    window.visualViewport?.addEventListener("scroll", updatePosition);
    const observer = new ResizeObserver(() => updatePosition());
    if (inputRef.current) observer.observe(inputRef.current);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      window.visualViewport?.removeEventListener("resize", updatePosition);
      window.visualViewport?.removeEventListener("scroll", updatePosition);
      observer.disconnect();
    };
  }, [menuOpen, anchored]);

  function closeSearch() {
    if(mobileExpanded){setMobileExpanded(false);requestAnimationFrame(()=>boxRef.current?.focus({preventScroll:true}));}
    setOpen(false);
    setActiveIndex(-1);
    inputRef.current?.blur();
  }
  function activateInput() {
    if(!contained&&!mobileExpanded&&matchMedia('(max-width: 760px), (pointer: coarse) and (max-height: 600px)').matches){
      originalForm.current=inputRef.current?.form??null;
      setMobileExpanded(true);
    }
    setOpen(true);
  }

  function clearSearch() {
    onExactArtist?.(null);
    setQuery("");
    onQueryChange?.("");
    setCorrections([]); setMatchedQuery("");
    setItems([]);
    setLoading(false);
    setOpen(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  }

  function updateQuery(value: string) {
    onExactArtist?.(null);
    onQueryChange?.(value);
    const canSearch = value.trim().length >= 2;
    setQuery(value); setLoading(canSearch); setOpen(canSearch); setActiveIndex(-1); setFailure("");
    setCorrections([]); setMatchedQuery(""); setItems([]);
  }

  function handleKeyboard(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (contained || mobileExpanded) return;
      event.preventDefault();
      closeSearch();
      return;
    }

    if (!visibleItems.length || !menuOpen) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      keyboardSelection.current = true;
      setActiveIndex((current) => (current + 1) % visibleItems.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      keyboardSelection.current = true;
      setActiveIndex((current) => (current <= 0 ? visibleItems.length - 1 : current - 1));
    } else if (event.key === "Enter" && (activeIndex >= 0 || includeMusic && exactArtist)) {
      event.preventDefault();
      const selection=activeIndex>=0 ? visibleItems[activeIndex] : exactArtist!;
      recordSelection(selection);
      router.push(suggestionHref(selection));
      onNavigate?.();
      closeSearch();
    }
  }

  function suggestionHref(item: Suggestion) {
    if (includeMusic && (item.type === "Track" || item.type === "Music video")) return `/music/${item.imdbCode}`;
    return item.href && (item.type === "artist" && item.href.startsWith("/music/artists/") || item.type === "Album" && item.href.startsWith("/music?album=")) ? item.href : hrefForItem(item);
  }
  function recordSelection(item: Suggestion) {
    rememberSearch(query);
    if (!cinemaSearch || item.type === "artist" || item.type === "Album" || item.type === "Track" || item.type === "Music video") return;
    void fetch("/api/search/selection", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: item.imdbCode }) }).catch(() => {});
  }

  const menu = menuOpen ? (
    <div
      ref={menuRef}
      className={`suggest-menu ${anchored ? "suggest-menu-portal" : ""}`}
      data-search-theme={cinemaSearch ? "cinema" : "music"}
      style={anchored ? portalPosition ?? undefined : undefined}
    >
      <div className="suggest-menu-head">
        <strong>{copy.heading}</strong>
        <span className="suggest-menu-order">{copy.order}</span>
        {!loading && <span className="suggest-menu-count">{visibleItems.length}</span>}
      </div>

      {cinemaSearch && fixedKind === undefined && !mobileExpanded && <div className="suggest-type-filters" role="group" aria-label={locale === "fa" ? "نوع نتیجه" : locale === "hi" ? "नतीजों का प्रकार" : "Result type"}>
        {(["all", "movie", "series"] as const).map((value) => <button key={value} type="button" aria-pressed={kind === value} onClick={() => {
          if (value === kind) return;
          chooseKind(value); setItems([]); setActiveIndex(-1); setLoading(true); inputRef.current?.focus();
        }}>{value === "all" ? t.common.all : typeLabel(value, locale)}</button>)}
      </div>}
      {!loading && <SearchCorrections corrections={corrections} matchedQuery={matchedQuery} locale={locale} onSelect={value => { updateQuery(value); inputRef.current?.focus(); }} />}
      <div id={listId} className="suggest-results" role="listbox" aria-label={copy.heading} aria-busy={loading}>
        {loading && visibleItems.length === 0 && <p className="suggest-empty" role="status">{locale === "fa" ? "داریم نزدیک‌ترین اسم‌ها رو پیدا می‌کنیم…" : locale === "hi" ? "मिलते-जुलते नाम खोज रहे हैं…" : "Finding the closest titles…"}</p>}
        {visibleItems.map((item, index) => (
          <Fragment key={item.imdbCode}>
          {!cinemaSearch && (index === 0 || (visibleItems[index - 1].type === "artist") !== (item.type === "artist")) && <div className="suggest-type-heading" role="presentation">{item.type === "artist" ? (locale === "fa" ? "خواننده‌ها" : locale === "hi" ? "कलाकार" : "Artists") : (locale === "fa" ? "آثار" : locale === "hi" ? "गाने" : "Tracks")}</div>}
          <Link
            prefetch={false}
            id={`${listId}-${index}`}
            key={item.imdbCode}
            className={`suggest-item ${styles.resultRow} ${activeIndex === index ? "is-active" : ""}`}
            href={suggestionHref(item)}
            role="option"
            aria-selected={activeIndex === index}
            onMouseMove={() => { keyboardSelection.current = false; setActiveIndex(index); }}
            onClick={() => { recordSelection(item); closeSearch(); onNavigate?.(); }}
          >
            {item.posterUrl ? (
              <img
                src={sizedImageUrl(item.posterUrl, 120) ?? item.posterUrl}
                alt=""
                loading="lazy"
                decoding="async"
              />
            ) : (
              <span className="suggest-poster-fallback" aria-hidden="true">{item.title.slice(0, 1)}</span>
            )}
            <span className="suggest-result-copy">
              <strong><bdi>{locale === "fa" && item.persianTitle || item.title}</bdi></strong>
              <small>
                {item.year && <bdi>{item.year}</bdi>}
                {item.trackCount != null ? <span>{item.trackCount.toLocaleString(locale)} {locale === "fa" ? "اثر" : locale === "hi" ? "गाने" : "tracks"}</span> : item.type !== "artist" && <span>{typeLabel(item.type, locale)}</span>}
                {item.artists?.[0] && <bdi>{item.artists[0]}</bdi>}
                {locale === "fa" && item.persianTitle && item.persianTitle !== item.title && <bdi className={styles.originalTitle}>{item.title}</bdi>}
              </small>
            </span>
            {item.imdbRating ? <span className={styles.rating} dir="ltr">IMDb <b>{item.imdbRating.toFixed(1)}</b></span> : <ArrowUpRight className="suggest-result-arrow" size={17} aria-hidden="true" />}
          </Link>
          </Fragment>
        ))}
        {!loading && visibleItems.length === 0 && <p className="suggest-empty" role="status">{failure || copy.empty}</p>}
      </div>

      {!contained && !mobileExpanded && !loading && !visibleItems.length &&
        <SearchActions compact locale={locale} query={query} kind={cinemaSearch ? effectiveKind : "music"} onNavigate={closeSearch} />}
      {visibleItems.length > 0 && (
        <Link prefetch={false} className="suggest-view-all" href={archiveQuery !== undefined ? archiveSearchHref(scope, query, effectiveKind) : exactArtist?.href || (onlyMusicMatches ? `/music?q=${encodeURIComponent(query.trim())}` : `${viewAllHref(query.trim())}${cinemaSearch && effectiveKind !== "all" ? `&type=${effectiveKind}` : ""}`)} onClick={() => { rememberSearch(query); closeSearch(); onNavigate?.(); }}>
          <span>{exactArtist ? (locale==='fa'?'همهٔ آثار این خواننده':locale === "hi" ? "इस कलाकार के सभी गाने" : 'All tracks by this artist') : onlyMusicMatches ? (locale === "fa" ? "همهٔ نتایج موسیقی" : locale === "hi" ? "संगीत के सभी नतीजे" : "All music results") : copy.viewAll}</span>
          <ArrowUpRight size={17} aria-hidden="true" />
        </Link>
      )}
    </div>
  ) : null;

  const field=(
    <div ref={boxRef} tabIndex={-1} className={`suggest-box ${menuOpen ? "is-open" : ""} ${!portal && !contained && !mobileExpanded ? styles.mobileSearch : ""}`} data-search-portal={anchored ? "true" : "false"}>
      <div className="suggest-mobile-head">
        <div>
          <span className="label">{t.common.search}</span>
          <strong>{copy.hint}</strong>
        </div>
        <button type="button" onClick={closeSearch} aria-label={copy.close}>
          <X size={20} />
        </button>
      </div>

      <div className="suggest-input-shell has-voice">
        <Search className="suggest-input-icon" size={19} aria-hidden="true" />
        <input
          ref={inputRef}
          className="search"
          name={name}
          value={query}
          onChange={(event) => {
            updateQuery(event.target.value);
          }}
          onFocus={activateInput}
          onClick={activateInput}
          onKeyDown={handleKeyboard}
          placeholder={placeholder}
          aria-label={placeholder}
          autoComplete="off"
          enterKeyHint="search"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus={contained||mobileExpanded}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={menuOpen}
          aria-controls={listId}
          aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
        />
        {loading ? (
          <LoaderCircle className="suggest-loading" size={18} aria-label={t.common.loading} />
        ) : query ? (
          <button className="suggest-clear" type="button" onClick={clearSearch} aria-label={copy.clear}>
            <X size={17} />
          </button>
        ) : null}
        <VoiceSearch locale={locale} onAccept={value => { updateQuery(value); inputRef.current?.focus(); }} />
      </div>

      {filters}
      {open&&!searchable&&!contained&&!mobileExpanded&&<SearchHistory locale={locale} onSelect={value=>{updateQuery(value);inputRef.current?.focus();}}/>}
      {mobileExpanded&&cinemaSearch&&fixedKind===undefined&&<div className="suggest-type-filters" role="group" aria-label={locale==='fa'?'نوع نتیجه':locale === "hi" ? "नतीजों का प्रकार" : 'Result type'}>
        {(['all','movie','series'] as const).map(value=><button key={value} type="button" aria-pressed={kind===value} onClick={()=>{chooseKind(value);setActiveIndex(-1);setItems([]);setLoading(searchable);inputRef.current?.focus();}}>{value==='all'?t.common.all:typeLabel(value,locale)}</button>)}
      </div>}
      {!anchored && menu}
      {anchored && portalPosition && typeof document !== "undefined" ? createPortal(menu, document.body) : null}
    </div>
  );
  if(!mobileExpanded)return field;
  const fa=locale==='fa';
  return <>
    <div className="suggest-box"><input type="hidden" name={name} value={query}/><button type="button" className={styles.mobileReturn} onClick={()=>setMobileExpanded(true)}><Search size={19}/>{query||placeholder}</button></div>
    <ResponsiveDialog className={surface.dialog} open onClose={closeSearch} initialFocus="input[role=combobox]" title={fa?(cinemaSearch?'جست‌وجوی فیلم و سریال':'جست‌وجوی موسیقی'):locale === "hi" ? (cinemaSearch ? "फ़िल्में और सीरीज़ खोजें" : "संगीत खोजें") : 'Search'} closeLabel={copy.close} dir={fa?'rtl':'ltr'} theme={cinemaSearch?'cinema':'music'}>
      <div className={surface.search} data-mobile-search data-searching={searchable}>
        <form role="search" onSubmit={event=>{
          event.preventDefault();event.stopPropagation();
          const parent=originalForm.current;
          let href=viewAllHref(query.trim());
          if(parent){const url=new URL(parent.action,location.href),data=new FormData(parent);url.search='';for(const [key,value]of data)if(typeof value==='string')url.searchParams.append(key,value);url.searchParams.set(name,query.trim());href=url.pathname+url.search;}
          if(cinemaSearch&&effectiveKind!=='all'){const url=new URL(href,location.href);url.searchParams.set('type',effectiveKind);href=url.pathname+url.search;}
          router.push(archiveQuery !== undefined ? archiveSearchHref(scope, query, effectiveKind) : href);onNavigate?.();closeSearch();
        }}>
          {field}
          {!searchable&&<SearchStart locale={locale} music={!cinemaSearch} onSelect={value=>{updateQuery(value);inputRef.current?.focus();}}/>}
        </form>
        <SearchActions compact locale={locale} query={query} kind={cinemaSearch ? effectiveKind : "music"} onNavigate={closeSearch} />
      </div>
    </ResponsiveDialog>
  </>;
}

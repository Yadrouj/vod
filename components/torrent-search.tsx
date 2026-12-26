"use client";

import Form from "next/form";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowUpRight, Bookmark, Check, Copy, Download, File, Link2, LoaderCircle, Magnet, Search, Share2, Trash2 } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import type { ArchiveTorrent, ArchiveType } from "@/lib/archive-torrents";
import { readTorrentDirectory } from "@/lib/torrent-directory";
import { parseTorrentLink, readTorrentFragment, validExtSearch, type ImportedTorrent } from "@/lib/torrent-links";
import { parseExtListing, searchExtEntries } from "@/lib/ext-torrent-list";
import { readBookmarks, torrentHref, torrentStorage, type Bookmark as Saved } from "@/lib/torrent-saves";
import { TorrentTelegram } from "./torrent-telegram";
import styles from "./torrent-search.module.css";

const labels = {
  all: ["همه", "All", "सभी"], movies: ["فیلم", "Films", "फ़िल्में"], software: ["نرم‌افزار", "Software", "सॉफ़्टवेयर"],
  texts: ["متن", "Texts", "पाठ"], data: ["داده", "Data", "डेटा"], image: ["تصویر", "Images", "तस्वीरें"], web: ["وب", "Web", "वेब"],
};
type Props = { query:string; item:string; kind:ArchiveType; locale:Locale; view:"search"|"saved"|"directory"; indexed: ImportedTorrent[] };
type SearchState = "idle" | "loading" | "done" | "error" | "limit" | "invalid";

function Result({ entry, locale, saved, toggle }: {
  entry:ArchiveTorrent | ImportedTorrent; locale: Locale; saved:boolean; toggle:() => void;
}) {
  const fa = locale === "fa";
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState("");
  const [loading, setLoading] = useState(false);
  const [shareable, setShareable] = useState<File | null>(null);
  const [resolvedUrl, setDirectUrl] = useState("");
  const directUrl = resolvedUrl || ("kind" in entry && entry.directUrl && parseTorrentLink(entry.directUrl)?.kind === "file" ? entry.directUrl : "");
  const external = entry.id.startsWith("dir-") || entry.id.startsWith("distro-");
  const label = fa ? "دریافت فایل" : locale === "hi" ? "डाउनलोड करें" : "Download";
  const href = torrentHref(entry.id);
  async function share() {
    setManual(""); setMessage("");
    const url = new URL(href, window.location.origin).href;
    try {
      if (navigator.share) { await navigator.share({ title: entry.title, url }); return; }
      await navigator.clipboard.writeText(url);
      setMessage(fa ? "پیوند کپی شد" : locale === "hi" ? "लिंक कॉपी हो गया" : "Link copied");
    } catch (error) {
      if ((error as Error).name !== "AbortError") setManual(url);
    }
  }
  async function download() {
    if (loading) return;
    setMessage(""); setLoading(true);
    try {
      const res = await fetch("/api/torrents/download?item=" + encodeURIComponent(entry.id), { signal: AbortSignal.timeout(35000) });
      if (!res.ok || !res.headers.get("content-type")?.includes("application/x-bittorrent")) throw Error();
      const file = new window.File([await res.blob()], entry.id + ".torrent", {type:"application/x-bittorrent"});
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url; link.download = file.name;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      if (navigator.canShare?.({files:[file]})) setShareable(file);
      setMessage(fa ? "فایل برای دانلود آماده شد" : locale === "hi" ? "डाउनलोड का अनुरोध भेजा गया" : "Download requested");
    } catch {
      setMessage(fa ? "دانلود انجام نشد. صفحهٔ ناشر را بررسی کنید." : locale === "hi" ? "डाउनलोड नहीं हो सका। प्रकाशक का पेज देखें।" : "Download failed. Check the publisher page.");
    } finally { setLoading(false); }
  }
  async function resolveDirectFile() {
    if (loading || !("kind" in entry) || entry.kind !== "ext") return;
    setLoading(true); setMessage("");
    try {
      const response = await fetch("/api/torrents/ext-file?" + new URLSearchParams({item: entry.url}), {signal: AbortSignal.timeout(10000)});
      if (!response.ok) throw Error();
      const result = await response.json();
      if (result.status === "available" && typeof result.url === "string" && parseTorrentLink(result.url)?.kind === "file") {
        setDirectUrl(result.url);
        setMessage(fa ? "پیوند مستقیم فایل آماده است." : locale === "hi" ? "फ़ाइल का लिंक तैयार है।" : "Direct file link ready.");
      } else {
        setMessage(fa ? "پیوند مستقیم از منبع قابل دریافت نیست. صفحهٔ EXT.to را باز کنید." : locale === "hi" ? "सीधा लिंक नहीं मिला। EXT.to पेज देखें।" : "Direct file link unavailable. Open the EXT.to source page.");
      }
    } catch {
      setMessage(fa ? "بررسی پیوند انجام نشد. دوباره تلاش کنید." : locale === "hi" ? "लिंक की जाँच नहीं हो सकी।" : "Unable to check the file link. Try again.");
    } finally { setLoading(false); }
  }
  return <article className={styles.result} data-torrent-result data-source={"kind" in entry ? entry.kind : "publisher"}>
    <div className={styles.meta}>
      <h2 dir="auto">{entry.title}</h2>
      <div>
        {"kind" in entry ? <>
          <span dir="ltr" className={styles.source}>{entry.source}</span>
          {entry.sizeLabel && <span dir="ltr">{entry.sizeLabel}</span>}
          {entry.kind === "ext" && <>
            <span className={styles.seed}>↑ {entry.seeders?.toLocaleString(locale) ?? "—"} <small>{fa ? "سید" : "Seeds"}</small></span>
            <span className={styles.leech}>↓ {entry.leechers?.toLocaleString(locale) ?? "—"} <small>{fa ? "لیچ" : "Leechers"}</small></span>
            {entry.snapshotDate && <span>{fa ? "آمار ثبت‌شده در" : locale === "hi" ? "आँकड़ों की तारीख" : "Counts from"} <time dir="ltr" dateTime={entry.snapshotDate}>{entry.snapshotDate}</time></span>}
          </>}
          {directUrl && <span className={styles.direct}>.torrent</span>}
        </> : <>
        <a dir="ltr" href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">{new URL(entry.sourceUrl).hostname}<ArrowUpRight size={13} /></a>
        {entry.year && <span>{entry.year}</span>}
        {!external && <a dir="ltr" href={entry.licenseUrl} target="_blank" rel="noopener noreferrer">{entry.license}</a>}
        {entry.size !== null && <span dir="ltr">{Math.ceil(entry.size / 1024)} KB</span>}
        </>}
      </div>
    </div>
    <div className={styles.actions}>
      {"kind" in entry ? <a className={entry.kind === "ext" ? "" : styles.primary} data-torrent-open={entry.kind} href={entry.url} rel="noopener noreferrer" target="_blank">
        {entry.kind === "magnet" ? <><Magnet size={17}/>{fa ? "باز کردن" : locale === "hi" ? "खोलें" : "Open"}</>
          : entry.kind === "ext" ? <><ArrowUpRight size={17}/>EXT.to</> : <><Download size={17}/>{label}</>}
      </a> : external ? <a className={styles.primary} data-torrent-download href={entry.downloadUrl} rel="noopener noreferrer" target="_blank">
        <Download size={17}/>{label}</a>
        : <button className={styles.primary} data-torrent-download disabled={loading} onClick={download}>
          {loading ? <LoaderCircle className={styles.spin} size={17}/> : <Download size={17}/>}{label}</button>}
      {"kind" in entry && entry.kind === "ext" && (directUrl
        ? <a className={styles.primary} data-torrent-direct href={directUrl} target="_blank" rel="noopener noreferrer" download><Download size={17}/>{label} .torrent</a>
        : <button className={styles.primary} data-torrent-resolve disabled={loading} onClick={resolveDirectFile}>{loading ? <LoaderCircle size={17} className={styles.spin}/> : <Download size={17}/>}
          {fa ? "بررسی فایل" : locale === "hi" ? "फ़ाइल जाँचें" : "Check .torrent"}</button>)}
      <TorrentTelegram entry={entry} locale={locale} directUrl={directUrl} />
      <button data-torrent-save onClick={toggle} aria-pressed={saved}>{saved ? <Check size={16}/> : <Bookmark size={16}/>}
        {saved ? (fa ? "ذخیره شد" : locale === "hi" ? "सेव हो गया" : "Saved") : (fa ? "ذخیره" : locale === "hi" ? "सेव करें" : "Save")}</button>
      <button data-torrent-share onClick={share}><Share2 size={16}/>{fa ? "ارسال" : locale === "hi" ? "शेयर करें" : "Share"}</button>
      {shareable && <button onClick={() => navigator.share({files:[shareable]}).catch(error => {
        if (error.name !== "AbortError") setMessage(fa ? "ارسال فایل امکان‌پذیر نیست." : locale === "hi" ? "फ़ाइल शेयर नहीं हो सकती।" : "File sharing unavailable.");
      })}><File size={16}/>{fa ? "ارسال فایل" : locale === "hi" ? "फ़ाइल भेजें" : "Send file"}</button>}
    </div>
    {message && <small role="status">{message}</small>}
    {manual && <label className={styles.copy}><Copy size={16}/>{fa ? "پیوند را کپی کنید" : locale === "hi" ? "यह लिंक कॉपी करें" : "Copy this link"}
      <input readOnly dir="ltr" value={manual} onFocus={event=>event.target.select()} /></label>}
  </article>;
}

function listenToFragment(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function CombinedResults({ locale, query, kind, saved, toggle, indexed, publishers, state }: Pick<Props, "locale" | "query" | "kind" | "indexed"> & {
  saved: Saved[]; toggle: (entry: Saved) => void; publishers: ArchiveTorrent[]; state: SearchState;
}) {
  const fa = locale === "fa", hi = locale === "hi";
  const [invalid, setInvalid] = useState<"link" | null>(null);
  const fragment = useSyncExternalStore(listenToFragment, () => location.hash, () => "");
  const imported = readTorrentFragment(fragment);
  const [list, setList] = useState<{ items: ImportedTorrent[]; source: "live" | "cache" | "index"; checkedAt?: number }>();
  const [source, setSource] = useState<"all" | "ext" | "publishers">("all");
  const [limit, setLimit] = useState(12);
  const [failed, setFailed] = useState(false);
  const [local, setLocal] = useState<ImportedTorrent[]>([]);
  const [fileError, setFileError] = useState(false);
  const [filter, setFilter] = useState("");
  const [sort,setSort]=useState<"relevance"|"seeds"|"peers"|"direct">("relevance");
  const fileRevision = useRef(0);
  const searchExt = Boolean(query && validExtSearch(query) && ["all", "movies", "software"].includes(kind));
  useEffect(() => {
    if (!searchExt) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ q: query });
    if (kind !== "all") params.set("type",kind);
    fetch("/api/torrents/ext?" + params, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error();
        const page = await response.json();
        if (!Array.isArray(page.items)) throw Error();
        if (!controller.signal.aborted) setList(page);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [query, kind, searchExt]);
  async function readList(file: globalThis.File) {
    const revision = ++fileRevision.current;
    setLocal([]); setFilter(""); setFileError(false); setLimit(12); setSource("all");
    try {
      if (file.size > 2_000_000 || !/\.(?:html?|txt)$/i.test(file.name)) throw Error();
      const entries = parseExtListing(await file.text());
      if (!entries.length) throw Error();
      if (revision === fileRevision.current) setLocal(entries);
    } catch { if (revision === fileRevision.current) setFileError(true); }
  }
  const matches = local.length ? (filter.trim() ? searchExtEntries(local, filter, 500) : local)
    : list?.items.length ? list.items : indexed;
  const ext = matches.filter(entry => entry.id !== imported?.id);
  const visible: (ArchiveTorrent | ImportedTorrent)[] = [];
  // Alternate providers so neither a long archive list nor many releases of a
  // single title push the other source off the first screen.
  for (let i = 0; i < Math.max(ext.length, publishers.length); i++) {
    if (source !== "publishers" && ext[i]) visible.push(ext[i]);
    if (source !== "ext" && !local.length && publishers[i]) visible.push(publishers[i]);
  }
  if (sort !== "relevance") {
    const weight = (entry: ArchiveTorrent | ImportedTorrent) => {
      if (sort === "direct") return Number(!("kind" in entry) || !!entry.directUrl);
      if (!("kind" in entry)) return -1;
      return (sort === "seeds" ? entry.seeders : entry.leechers) ?? -1;
    };
    visible.sort((a, b) => weight(b) - weight(a));
  }
  const waiting = searchExt && !list && !failed;
  const extSource = local.length ? "file" : list?.source ?? (indexed.length ? "index" : undefined);
  function preview(raw: string) {
    const entry = parseTorrentLink(raw);
    if (!entry) { setInvalid("link"); return; }
    setInvalid(null);
    window.location.hash = torrentHref(entry.id).split("#")[1];
  }
  return <div className={styles.ext}>
    <details className={styles.importBox} open={imported || invalid === "link" ? true : undefined}>
    <summary>{fa ? "افزودن پیوند یا فهرست نتایج" : hi ? "लिंक या नतीजों की फ़ाइल जोड़ें" : "Add a link or a results file"}</summary>
    <form className={styles.search} onSubmit={event => {
      event.preventDefault();
      preview(String(new FormData(event.currentTarget).get("link") || ""));
    }}>
      <label><Link2 size={20}/><input name="link" dir="ltr" required maxLength={8192} inputMode="url" autoComplete="off" spellCheck={false}
        aria-label={fa ? "پیوند نتیجه، مگنت یا فایل تورنت" : hi ? "नतीजे का लिंक, मैग्नेट या टॉरेंट" : "Result, magnet or torrent file link"}
        placeholder="EXT.to / magnet:? / https://… .torrent"/></label>
      <button data-ext-preview type="submit">{fa ? "بررسی پیوند" : hi ? "लिंक देखें" : "Preview link"}</button>
    </form>
    <p>{fa ? "فایل HTML صفحهٔ نتایج EXT.to یا فایل متنی پیوندها را انتخاب کنید. فایل تا ۲ مگابایت فقط در مرورگر خوانده می‌شود." : hi ? "EXT.to के नतीजों की HTML फ़ाइल या लिंक की TXT सूची चुनें। 2 MB तक की फ़ाइल सिर्फ़ ब्राउज़र में पढ़ी जाएगी।" : "Choose a saved EXT.to results page or a text list of links. Files up to 2 MB are read only in this browser."}</p>
    <input data-ext-import type="file" accept=".html,.htm,.txt" aria-label={fa ? "فهرست نتایج" : hi ? "नतीजों की फ़ाइल" : "Results file"} onChange={event=>{
      const file = event.target.files?.[0]; if (file) void readList(file); event.target.value = "";
    }}/>
    {fileError && <p role="alert">{fa ? "فایل معتبر نبود یا پیوند نتیجه نداشت." : hi ? "फ़ाइल मान्य नहीं है या इसमें कोई नतीजा नहीं है।" : "Invalid file or no EXT.to results found."}</p>}
    </details>
    <div aria-live="polite">
      {invalid === "link" || (!invalid && fragment.startsWith("#link=") && !imported)
        ? <p role="alert">{fa ? "پیوند صفحهٔ نتیجهٔ EXT.to، مگنت عمومی یا نشانی HTTPS فایل ‎.torrent را وارد کنید." : hi ? "EXT.to के नतीजे का लिंक, सार्वजनिक मैग्नेट या HTTPS .torrent फ़ाइल दें।" : "Use an EXT.to result page, a public magnet or an HTTPS .torrent file."}</p>
        : imported && <Result key={imported.id} entry={imported} locale={locale} saved={saved.some(s=>s.id===imported.id)} toggle={()=>toggle(imported)}/>}
    </div>
    {imported?.kind === "magnet" && invalid !== "link" && <p>{fa ? "برای باز کردن مگنت به برنامهٔ تورنت نیاز دارید. فقط نام و شناسه حفظ می‌شوند. آدرس‌های ردیاب حذف می‌شوند." : hi ? "मैग्नेट टॉरेंट ऐप में खुलता है। सिर्फ़ नाम और हैश रखे जाते हैं। ट्रैकर हटा दिए जाते हैं।" : "Open magnets in a torrent app. Only the name and hash are kept. Tracker addresses are removed."}</p>}
    {local.length > 0 && <div className={styles.localList}>
      <label className={styles.filter}><Search size={18}/><input value={filter} dir="auto" onChange={e=>setFilter(e.target.value)} placeholder={fa?"جستجو در فایل":hi?"फ़ाइल में खोजें":"Filter this file"}/></label>
      <button type="button" onClick={()=>setLocal([])}>{fa ? "بستن فایل" : hi ? "फ़ाइल बंद करें" : "Close file"}</button>
    </div>}
    {!local.length && searchExt && <div className={styles.providers} role="group" aria-label={fa ? "منبع نتایج" : hi ? "स्रोत" : "Sources"}>
      {([
        ["all", fa ? "همه" : hi ? "सभी" : "All", ext.length + publishers.length],
        ["ext", "EXT.to", waiting && !ext.length ? "…" : ext.length],
        ["publishers", fa ? "سایر منابع" : hi ? "अन्य स्रोत" : "Other sources", state === "loading" ? "…" : publishers.length],
      ] as const).map(([id, name, count]) => <button key={id} type="button" aria-pressed={source === id} data-provider={id}
        onClick={() => { setSource(id); setLimit(12); }}>{name} <b>{typeof count === "number" ? count.toLocaleString(locale) : count}</b></button>)}
    </div>}
    <div className={styles.extStatus} aria-live="polite" data-ext-source={extSource}>
      {!local.length && searchExt && source !== "publishers" && <p>
        {waiting && <LoaderCircle aria-hidden size={15} className={styles.spin}/>}
        {waiting ? (fa ? "در حال بررسی نتایج زندهٔ EXT.to…" : hi ? "EXT.to से ताज़ा नतीजे खोज रहे हैं…" : "Checking live EXT.to listings…")
          : extSource === "live" ? (fa ? "نتایج زندهٔ EXT.to" : hi ? "EXT.to के ताज़ा नतीजे" : "Live EXT.to results")
          : extSource === "cache" ? (fa ? "آخرین نتایج ذخیره‌شدهٔ EXT.to" : hi ? "EXT.to के पिछले नतीजे" : "Last available EXT.to results")
          : matches.length ? (fa ? "نتایج از فهرست ذخیره‌شدهٔ EXT.to است. آمار ممکن است تغییر کرده باشد." : hi ? "EXT.to की सेव की गई सूची। आँकड़े बदल सकते हैं।" : "Saved EXT.to listings. Counts may have changed.")
          : (fa ? "در فهرست EXT.to موردی پیدا نشد." : hi ? "EXT.to की सूची में कोई नतीजा नहीं मिला।" : "No match in the EXT.to index.")}
        {!waiting && !matches.length && !list?.checkedAt && (fa ? " جستجوی زنده در دسترس نیست." : hi ? " लाइव खोज उपलब्ध नहीं है।" : " Live search is unavailable.")}
      </p>}
      {!local.length && query && source !== "ext" && <>
        {state === "loading" && <p><LoaderCircle aria-hidden size={15} className={styles.spin}/>{fa ? "در حال جستجو در منابع دیگر…" : hi ? "अन्य स्रोतों में खोज रहे हैं…" : "Searching other sources…"}</p>}
        {state === "done" && !publishers.length && (!ext.length || source === "publishers") &&
          <p>{fa ? "در منابع دیگر نتیجه‌ای نبود." : hi ? "अन्य स्रोतों से कोई नतीजा नहीं मिला।" : "No matches from other sources."}</p>}
        {state === "limit" && <p>{fa ? "برای جستجو در منابع دیگر یک دقیقه صبر کنید." : hi ? "अन्य स्रोतों के लिए एक मिनट बाद कोशिश करें।" : "Try other sources in a minute."}</p>}
        {state === "error" && <p>{fa ? "منابع دیگر در دسترس نیستند." : hi ? "अन्य स्रोत उपलब्ध नहीं हैं।" : "Other sources are unavailable."}</p>}
        {state === "invalid" && <p>{fa ? "برای منابع دیگر نام کوتاه‌تری وارد کنید." : hi ? "छोटे नाम से खोजें।" : "Try a shorter title for the other sources."}</p>}
      </>}
      {!!local.length && <p>{visible.length
        ? (fa ? "نتایج فایل محلی" : hi ? "फ़ाइल के नतीजे" : "Matches in this file") + " · " + visible.length.toLocaleString(locale)
        : fa ? "موردی پیدا نشد." : hi ? "कोई नतीजा नहीं मिला।" : "No matches in this file."}</p>}
    </div>
    {visible.length > 0 && source !== "publishers" && !!ext.length && <div className={styles.resultTools}>
      <label>{fa ? "مرتب‌سازی" : hi ? "क्रम" : "Sort"} <select value={sort} onChange={event => { setSort(event.target.value as typeof sort); setLimit(12); }}>
        <option value="relevance">{fa ? "ارتباط" : hi ? "प्रासंगिकता" : "Relevance"}</option>
        <option value="seeds">{fa ? "بیشترین سید" : hi ? "सबसे ज़्यादा सीड" : "Most seeds"}</option>
        <option value="peers">{fa ? "بیشترین لیچ" : hi ? "सबसे ज़्यादा लीच" : "Most leechers"}</option>
        <option value="direct">{fa ? "لینک مستقیم" : hi ? "सीधा लिंक" : "Direct files"}</option>
      </select></label>
      <small>{fa ? "— یعنی آمار موجود نیست" : hi ? "— आँकड़े उपलब्ध नहीं हैं" : "— means no count available"}</small>
    </div>}
    {visible.slice(0, limit).map(entry => <Result key={entry.id} entry={entry} locale={locale} saved={saved.some(s=>s.id===entry.id)} toggle={()=>toggle(entry)}/>)}
    {visible.length > limit && <button className={styles.more} onClick={() => setLimit(n => n + 12)}>
      {fa ? "نتایج بیشتر" : hi ? "और नतीजे" : "Show more"} · {(visible.length - limit).toLocaleString(locale)}
    </button>}
  </div>;
}

export function TorrentSearch({ query, item, kind, locale, view, indexed }: Props) {
  const fa = locale === "fa";
  const [saved, setSaved] = useState<Saved[]>([]);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [results, setResults] = useState<ArchiveTorrent[]>([]);
  const [filter,setFilter] = useState("");
  const requested = view === "search" && Boolean(query || item);
  const [state,setState] = useState<SearchState>(requested ? "loading" : "idle");
  const active = useRef<AbortController|null>(null);

  useEffect(() => {
    const restore = () => {
      try { setSaved(readBookmarks(localStorage.getItem(torrentStorage))); }
      catch { setStorageError(true); }
      setReady(true);
    };
    restore();
    window.addEventListener("storage", restore);
    return () => { window.removeEventListener("storage",restore); active.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!requested) return;
    const controller=new AbortController();
    const params = new URLSearchParams(item ? { item } : { q:query, type:kind });
    fetch("/api/torrents?" + params, {signal:controller.signal}).then(async response => {
      if (!response.ok) {
        if (!controller.signal.aborted) setState(response.status === 429 ? "limit" : response.status === 400 ? "invalid" : "error");
        return;
      }
      const body = await response.json();
      if (!controller.signal.aborted) { setResults(body.items); setState("done"); }
    }).catch(() => { if (!controller.signal.aborted) setState("error"); });
    return () => controller.abort();
  }, [requested, item, query, kind]);

  function toggle(entry:Saved) {
    try {
      const previous = readBookmarks(localStorage.getItem(torrentStorage));
      const next = previous.some(x=>x.id===entry.id) ? previous.filter(x=>x.id!==entry.id)
        : [{id:entry.id,title:entry.title},...previous];
      localStorage.setItem(torrentStorage,JSON.stringify(next));
      setSaved(next); setStorageError(false);
    } catch { setStorageError(true); }
  }

  async function openFolder(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = String(new FormData(event.currentTarget).get("folder") || "");
    active.current?.abort();
    const next = new AbortController();
    active.current=next;
    setState("loading"); setResults([]); setFilter("");
    try {
      const listing = await readTorrentDirectory(url,next.signal);
      if (!next.signal.aborted) { setResults(listing); setState("done"); }
    } catch { if (!next.signal.aborted) setState("error"); }
  }

  const visible = results.filter(row=>row.title.toLowerCase().includes(filter.trim().toLowerCase()));
  return <section className={styles.tools}>
    {view === "search" && <>
      <Form prefetch={false} action="/torrents" className={styles.search}>
        <label><Search size={20}/><input name="q" dir="auto" aria-label={fa ? "نام فایل یا اثر" : locale === "hi" ? "फ़ाइल या शीर्षक" : "File or title"} minLength={2} maxLength={120} required
          defaultValue={query} placeholder={fa ? "نام فیلم، کتاب یا نرم‌افزار…" : locale === "hi" ? "फ़िल्म, किताब या सॉफ़्टवेयर का नाम…" : "Film, book or software name…"}/></label>
        <select name="type" defaultValue={kind} aria-label={fa ? "نوع فایل" : locale === "hi" ? "श्रेणी" : "Category"}>{Object.entries(labels).map(([id,names])=>
          <option key={id} value={id}>{names[fa ? 0 : locale === "hi" ? 2 : 1]}</option>)}</select>
        <button className={styles.primary} data-torrent-submit type="submit">{fa ? "جستجو" : locale === "hi" ? "खोजें" : "Search"}</button>
      </Form>
      {!requested && <p>{fa ? "جستجوی همزمان EXT.to، Internet Archive، اوبونتو، دبیان و آرچ" : locale === "hi" ? "EXT.to, Internet Archive, Ubuntu, Debian और Arch में एक साथ खोजें" : "Search EXT.to, Internet Archive, Ubuntu, Debian and Arch Linux together"}</p>}
      {state==="idle" && <div className={styles.examples}>
        {["Big Buck Bunny","Ubuntu","Debian","Arch Linux"].map(q=><Link key={q} href={"/torrents?q="+encodeURIComponent(q)} prefetch={false} dir="ltr">{q}<ArrowUpRight size={15}/></Link>)}
      </div>}
    </>}
    {view === "directory" && <>
      <form className={styles.search} onSubmit={openFolder}>
        <label><Search size={20}/><input name="folder" required type="url" dir="ltr" maxLength={1500} aria-label={fa ? "آدرس پوشه" : locale === "hi" ? "फ़ोल्डर का URL" : "Directory URL"} placeholder="https://example.org/torrents/"/></label>
        <button className={styles.primary} type="submit">{fa ? "نمایش فایل‌ها" : locale === "hi" ? "फ़ाइलें दिखाएँ" : "List files"}</button>
      </form>
      <p>{fa ? "یک پوشهٔ عمومی HTTPS با دسترسی مرورگر (CORS) وارد کنید. مرورگر شما مستقیماً فهرست را می‌خواند. تنها فایل‌های ‎.torrent همین پوشه نمایش داده می‌شوند." : locale === "hi" ? "किसी सार्वजनिक HTTPS फ़ोल्डर का पता डालें जहाँ ब्राउज़र से पहुँचने की अनुमति (CORS) हो। आपका ब्राउज़र सीधे सूची पढ़ेगा और सिर्फ़ इसी फ़ोल्डर की .torrent फ़ाइलें दिखाएगा।" : "Enter a public HTTPS directory that allows cross-origin access (CORS). Your browser reads the listing directly and shows .torrent files from this folder only."}</p>
      {!!results.length && <label className={styles.filter}><Search size={18}/><input value={filter} dir="auto" onChange={e=>setFilter(e.target.value)} placeholder={fa?"جستجو در فایل‌ها":locale === "hi" ? "फ़ाइलें छाँटें" : "Filter files"}/></label>}
    </>}
    {view === "saved" && ready && <>
      <p>{fa ? "پیوندهای ذخیره‌شده در همین مرورگر" : locale === "hi" ? "इस ब्राउज़र में सेव किए गए बुकमार्क" : "Bookmarks saved in this browser"}</p>
      {!saved.length && <p>{fa ? "هنوز پیوندی ذخیره نکرده‌اید." : locale === "hi" ? "आपने अभी कोई लिंक सेव नहीं किया है।" : "You haven’t saved any links yet."}</p>}
      {saved.map(entry=><div className={styles.saved} key={entry.id}>
        {entry.id.startsWith("link:") ? <a href={torrentHref(entry.id)} dir="auto" data-saved-item>{entry.title}</a>
          : entry.id.startsWith("dir-") ? <a href={torrentHref(entry.id)} target="_blank" rel="noopener noreferrer" dir="auto" data-saved-item>{entry.title} · {new URL(torrentHref(entry.id)).hostname}</a>
          : <Link prefetch={false} href={torrentHref(entry.id)} data-saved-item dir="auto">{entry.title}</Link>}
        <button aria-label={(fa?"حذف ":locale === "hi" ? "हटाएँ · " : "Remove ")+entry.title} onClick={()=>toggle(entry)}><Trash2 size={18}/></button>
      </div>)}
    </>}
    {storageError && <p role="alert">{fa ? "ذخیره‌سازی مرورگر در دسترس نیست." : locale === "hi" ? "ब्राउज़र में सेव करने की सुविधा उपलब्ध नहीं है।" : "Browser storage is unavailable."}</p>}
    {view==="search" && !item
      ? <CombinedResults key={query+"|"+kind} {...{locale,query,kind,saved,toggle,indexed,state}} publishers={visible}/>
      : <><div aria-live="polite">
      {state==="loading" && <div className={styles.loading}><LoaderCircle className={styles.spin} size={22}/>{fa ? "در حال بررسی فایل‌ها…" : locale === "hi" ? "फ़ाइलें जाँची जा रही हैं…" : "Checking files…"}</div>}
      {state==="done" && !visible.length && <p>{item ? (fa ? "این فایل دیگر در دسترس نیست." : locale === "hi" ? "यह फ़ाइल अब उपलब्ध नहीं है।" : "This file is no longer available.")
        : (fa ? "فایلی پیدا نشد. نام کوتاه‌تر یا املای دیگری را امتحان کنید." : locale === "hi" ? "कोई फ़ाइल नहीं मिली। छोटा नाम या अलग वर्तनी आज़माएँ।" : "No files found. Try a shorter title or another spelling.")}</p>}
      {state==="error" && <p role="alert">{view==="directory" ? (fa ? "پوشه باز نشد. نشانی و مجوز دسترسی مرورگر را بررسی کنید." : locale === "hi" ? "फ़ोल्डर नहीं खुला। URL और CORS की अनुमति जाँचें।" : "Directory unavailable. Check its URL and cross-origin access.")
        : (fa ? "جستجو در حال حاضر در دسترس نیست. دوباره تلاش کنید." : locale === "hi" ? "खोज अभी उपलब्ध नहीं है। फिर कोशिश करें।" : "Search is temporarily unavailable. Please retry.")}</p>}
      {state==="invalid" && <p>{fa ? "عبارت یا پیوند را بررسی کنید." : locale === "hi" ? "अपनी खोज या लिंक जाँचें।" : "Check your search or link."}</p>}
      {state==="limit" && <p>{fa ? "یک دقیقه صبر کنید و دوباره جستجو کنید." : locale === "hi" ? "एक मिनट बाद फिर कोशिश करें।" : "Please wait a minute and try again."}</p>}
    </div>
    {visible.map(entry=><Result key={entry.id} entry={entry} locale={locale} saved={saved.some(x=>x.id===entry.id)} toggle={()=>toggle(entry)} />)}
    </>}
  </section>;
}

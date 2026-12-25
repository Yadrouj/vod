"use client";

import Form from "next/form";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, Bookmark, Check, Copy, Download, File, LoaderCircle, Search, Share2, Trash2 } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import type { ArchiveTorrent, ArchiveType } from "@/lib/archive-torrents";
import { readTorrentDirectory } from "@/lib/torrent-directory";
import { readBookmarks, torrentHref, torrentStorage, type Bookmark as Saved } from "@/lib/torrent-saves";
import styles from "./torrent-search.module.css";

const labels = {
  all: ["همه", "All", "सभी"], movies: ["فیلم", "Films", "फ़िल्में"], software: ["نرم‌افزار", "Software", "सॉफ़्टवेयर"],
  texts: ["متن", "Texts", "पाठ"], data: ["داده", "Data", "डेटा"], image: ["تصویر", "Images", "तस्वीरें"], web: ["وب", "Web", "वेब"],
};
type Props = { query:string; item:string; kind:ArchiveType; locale:Locale; view:"search"|"saved"|"directory" };

function Result({ entry, locale, saved, toggle }: {
  entry:ArchiveTorrent; locale: Locale; saved:boolean; toggle:() => void;
}) {
  const fa = locale === "fa";
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState("");
  const [loading, setLoading] = useState(false);
  const [shareable, setShareable] = useState<File | null>(null);
  const directory = entry.id.startsWith("dir-");
  const external = directory || entry.id.startsWith("distro-");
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
  return <article className={styles.result} data-torrent-result>
    <div className={styles.meta}>
      <h2 dir="auto">{entry.title}</h2>
      <div>
        <a dir="ltr" href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">{new URL(entry.sourceUrl).hostname}<ArrowUpRight size={13} /></a>
        {entry.year && <span>{entry.year}</span>}
        {!external && <a dir="ltr" href={entry.licenseUrl} target="_blank" rel="noopener noreferrer">{entry.license}</a>}
        {entry.size !== null && <span dir="ltr">{Math.ceil(entry.size / 1024)} KB</span>}
      </div>
    </div>
    <div className={styles.actions}>
      {external ? <a className={styles.primary} data-torrent-download href={entry.downloadUrl} rel="noopener noreferrer" target="_blank">
        <Download size={17}/>{label}</a>
        : <button className={styles.primary} data-torrent-download disabled={loading} onClick={download}>
          {loading ? <LoaderCircle className={styles.spin} size={17}/> : <Download size={17}/>}{label}</button>}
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

export function TorrentSearch({ query, item, kind, locale, view }: Props) {
  const fa = locale === "fa";
  const [saved, setSaved] = useState<Saved[]>([]);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [results, setResults] = useState<ArchiveTorrent[]>([]);
  const [filter,setFilter] = useState("");
  const requested = view === "search" && Boolean(query || item);
  const [state,setState] = useState<"idle"|"loading"|"done"|"error"|"limit"|"invalid">(requested ? "loading" : "idle");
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
      <p>{fa ? "آثار با مجوز باز در Internet Archive و نسخه‌های رسمی اوبونتو و دبیان" : locale === "hi" ? "Internet Archive पर खुले लाइसेंस वाली सामग्री और Ubuntu व Debian की आधिकारिक रिलीज़" : "Openly licensed titles on Internet Archive and official Ubuntu and Debian releases"}</p>
      {state==="idle" && <div className={styles.examples}>
        {["Big Buck Bunny","Ubuntu","Debian"].map(q=><Link key={q} href={"/torrents?q="+encodeURIComponent(q)} prefetch={false} dir="ltr">{q}<ArrowUpRight size={15}/></Link>)}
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
        {entry.id.startsWith("dir-") ? <a href={torrentHref(entry.id)} target="_blank" rel="noopener noreferrer" dir="auto" data-saved-item>{entry.title} · {new URL(torrentHref(entry.id)).hostname}</a>
          : <Link prefetch={false} href={torrentHref(entry.id)} data-saved-item dir="auto">{entry.title}</Link>}
        <button aria-label={(fa?"حذف ":locale === "hi" ? "हटाएँ · " : "Remove ")+entry.title} onClick={()=>toggle(entry)}><Trash2 size={18}/></button>
      </div>)}
    </>}
    {storageError && <p role="alert">{fa ? "ذخیره‌سازی مرورگر در دسترس نیست." : locale === "hi" ? "ब्राउज़र में सेव करने की सुविधा उपलब्ध नहीं है।" : "Browser storage is unavailable."}</p>}
    <div aria-live="polite">
      {state==="loading" && <div className={styles.loading}><LoaderCircle className={styles.spin} size={22}/>{fa ? "در حال بررسی فایل‌ها…" : locale === "hi" ? "फ़ाइलें जाँची जा रही हैं…" : "Checking files…"}</div>}
      {state==="done" && !visible.length && <p>{item ? (fa ? "این فایل دیگر در دسترس نیست." : locale === "hi" ? "यह फ़ाइल अब उपलब्ध नहीं है।" : "This file is no longer available.")
        : (fa ? "فایلی پیدا نشد. نام کوتاه‌تر یا املای دیگری را امتحان کنید." : locale === "hi" ? "कोई फ़ाइल नहीं मिली। छोटा नाम या अलग वर्तनी आज़माएँ।" : "No files found. Try a shorter title or another spelling.")}</p>}
      {state==="error" && <p role="alert">{view==="directory" ? (fa ? "پوشه باز نشد. نشانی و مجوز دسترسی مرورگر را بررسی کنید." : locale === "hi" ? "फ़ोल्डर नहीं खुला। URL और CORS की अनुमति जाँचें।" : "Directory unavailable. Check its URL and cross-origin access.")
        : (fa ? "جستجو در حال حاضر در دسترس نیست. دوباره تلاش کنید." : locale === "hi" ? "खोज अभी उपलब्ध नहीं है। फिर कोशिश करें।" : "Search is temporarily unavailable. Please retry.")}</p>}
      {state==="invalid" && <p>{fa ? "عبارت یا پیوند را بررسی کنید." : locale === "hi" ? "अपनी खोज या लिंक जाँचें।" : "Check your search or link."}</p>}
      {state==="limit" && <p>{fa ? "یک دقیقه صبر کنید و دوباره جستجو کنید." : locale === "hi" ? "एक मिनट बाद फिर कोशिश करें।" : "Please wait a minute and try again."}</p>}
    </div>
    {visible.map(entry=><Result key={entry.id} entry={entry} locale={locale} saved={saved.some(x=>x.id===entry.id)} toggle={()=>toggle(entry)} />)}
  </section>;
}

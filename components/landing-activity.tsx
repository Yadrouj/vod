"use client";

import { Download, History, X } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { continueEntries, readDownloads, readProgress, type DownloadEntry, type ProgressEntry } from "@/lib/media-history";
import type { Locale } from "@/lib/i18n";
import styles from "./landing-refresh.module.css";
import {MusicHistoryList} from './music-history-list';
import {usePathname} from 'next/navigation';

const HistoryRail = lazy(() => import("./history-rail").then(module => ({ default: module.HistoryRail })));

export function openActivity(mode: "watch" | "download" | "music") {
  window.dispatchEvent(new CustomEvent("sarvnema:open-activity", { detail: mode }));
}

export function LandingActivity({ locale }: { locale: Locale }) {
  const fa = locale === "fa";
  const music=usePathname().startsWith('/music');
  const recent=music?(fa?'آهنگ‌های اخیر':'Recent music'):(fa?'آخرین نمایش‌ها':'Recently watched');
  return <nav className={styles.activity} aria-label={fa ? "دسترسی سریع" : "Quick access"}>
    <button type="button" onClick={() => openActivity("download")} aria-haspopup="dialog" aria-label={fa ? "دانلودها" : "Downloads"} title={fa ? "دانلودها" : "Downloads"}><Download size={19} /></button>
    <button type="button" onClick={() => openActivity(music?"music":"watch")} aria-haspopup="dialog" aria-label={recent} title={recent}><History size={19} /></button>
  </nav>;
}

export function ActivityDialog({ locale }: { locale: Locale }) {
  const [mode, setMode] = useState<"watch" | "download" | "music-played" | "music-viewed" | null>(null);
  const [items, setItems] = useState<(ProgressEntry | DownloadEntry)[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const fa = locale === "fa";
  useEffect(() => {
    const open = (event: Event) => {
      const next = (event as CustomEvent).detail;
      if (next !== "watch" && next !== "download" && next !== "music") return;
      setItems([]); setMode(next==='music'?'music-played':next); dialog.current?.showModal();
    };
    window.addEventListener("sarvnema:open-activity", open);
    return () => window.removeEventListener("sarvnema:open-activity", open);
  }, []);
  useEffect(() => {
    if (!mode || mode==='music-played' || mode==='music-viewed') return;
    const read = () => setItems(mode === "watch" ? continueEntries(readProgress()) : readDownloads().sort((a, b) => b.at - a.at).slice(0, 20));
    read();
    window.addEventListener("storage", read);
    const event = mode === "watch" ? "sarvnema-progress" : "sarvnema-download";
    window.addEventListener(event, read);
    return () => { window.removeEventListener("storage", read); window.removeEventListener(event, read); };
  }, [mode]);
  const close = () => { dialog.current?.close(); setMode(null); };
  const downloads = fa ? "دانلودها" : "Downloads";
  const watched = fa ? "آخرین نمایش‌ها" : "Recently watched";
  const musicMode=mode==='music-played'||mode==='music-viewed';
  return <>
    <dialog ref={dialog} className={styles.historyDialog} dir={fa ? "rtl" : "ltr"} aria-labelledby="activity-title" onClose={() => setMode(null)} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <header><h2 id="activity-title">{musicMode?(fa?'موسیقی اخیر':'Recent music'):mode === "watch" ? watched : downloads}</h2><button autoFocus type="button" onClick={close} aria-label={fa ? "بستن" : "Close"}><X size={22} /></button></header>
      <div className="activity-mode-tabs" role="group" aria-label={fa ? "نوع سابقه" : "Activity type"}><button type="button" aria-pressed={mode === "watch"} onClick={() => setMode("watch")}>{watched}</button><button type="button" aria-pressed={musicMode} onClick={()=>setMode('music-played')}>{fa?'موسیقی':'Music'}</button><button type="button" aria-pressed={mode === "download"} onClick={() => setMode("download")}>{downloads}</button></div>
      {musicMode&&<><div className="activity-mode-tabs" role="group" aria-label={fa?'سابقهٔ موسیقی':'Music activity'}><button type="button" aria-pressed={mode==='music-played'} onClick={()=>setMode('music-played')}>{fa?'شنیده‌ها':'Played'}</button><button type="button" aria-pressed={mode==='music-viewed'} onClick={()=>setMode('music-viewed')}>{fa?'دیده‌ها':'Viewed'}</button></div><MusicHistoryList kind={mode==='music-played'?'played':'viewed'} fa={fa}/></>}
      {(mode==='watch'||mode==='download') && (items.length ? <Suspense fallback={<p role="status">{fa ? "در حال بارگذاری…" : "Loading…"}</p>}><HistoryRail items={items} mode={mode} /></Suspense> : <p className={styles.empty}>{fa ? "هنوز سابقه‌ای در این مرورگر ثبت نشده است." : "No activity saved in this browser yet."}</p>)}
      <p className={styles.privacy}>{fa ? "این فهرست فقط سابقهٔ همین مرورگر است." : "This list belongs to this browser only."}</p>
    </dialog>
  </>;
}

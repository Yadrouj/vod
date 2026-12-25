"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Download, Film, History, Library, ListMusic, Music2, Search, Users, WifiOff, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ActivityDialog, openActivity } from "./landing-activity";
import { DiscoverySearchDialog } from "./discovery-search";
import { WatchTogetherLauncher } from "./watch-together-launcher";
import type { Locale } from "@/lib/i18n";

export function MobileAppShell({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const watching = pathname.startsWith("/watch/");
  const room = pathname.startsWith("/watch-together/");
  const [roomMusic, setRoomMusic] = useState(false);
  const music = pathname.startsWith("/music") || (room && roomMusic);
  const fa = locale === "fa";
  const [offline, setOffline] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [searchPath, setSearchPath] = useState<string | null>(null);
  const searchOpen = searchPath === pathname;
  const [libraryOpen, setLibraryOpen] = useState(false);
  const libraryDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!room) return;
    // A room can switch between video and audio without changing its URL.
    let themeObserver: MutationObserver | undefined;
    const discovery = new MutationObserver(attach);
    function attach() {
      const stage = document.querySelector(".party-layout[data-media-theme]");
      if (!stage) return;
      discovery.disconnect();
      const read = () => setRoomMusic(stage.getAttribute("data-media-theme") === "music");
      read();
      themeObserver = new MutationObserver(read);
      themeObserver.observe(stage, { attributes: true, attributeFilter: ["data-media-theme"] });
    }
    discovery.observe(document.body, { childList: true, subtree: true });
    attach();
    return () => { discovery.disconnect(); themeObserver?.disconnect(); };
  }, [room, pathname]);

  useEffect(() => {
    const updateConnection = () => setOffline(!navigator.onLine);
    const installed = window.matchMedia('(display-mode: standalone)');
    const syncPresentation = () => {
      const apple = navigator as Navigator & {standalone?:boolean};
      document.documentElement.toggleAttribute('data-app-installed', installed.matches || apple.standalone === true || /\bSarvNemaAndroid\//.test(navigator.userAgent));
    };
    syncPresentation(); installed.addEventListener?.('change',syncPresentation);
    let availableHeight = innerHeight;
    const updateViewport = () => {
      const editing = Boolean(document.activeElement?.matches("input:not([type=range]):not([type=checkbox]), textarea, [contenteditable=true]"));
      if (!editing) availableHeight = Math.max(availableHeight, innerHeight);
      const keyboard = Boolean(window.visualViewport && innerHeight - window.visualViewport.height > 160) || (editing && availableHeight - innerHeight > 160);
      document.documentElement.dataset.appKeyboard = String(keyboard);
      setHidden(Boolean(document.fullscreenElement) || keyboard);
    };
    updateConnection(); updateViewport();
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    document.addEventListener("fullscreenchange", updateViewport);
    window.addEventListener("resize", updateViewport);
    document.addEventListener("focusin", updateViewport);
    document.addEventListener("focusout", updateViewport);
    window.visualViewport?.addEventListener("resize", updateViewport);
    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
      document.removeEventListener("fullscreenchange", updateViewport);
      window.removeEventListener("resize", updateViewport);
      document.removeEventListener("focusin", updateViewport);
      document.removeEventListener("focusout", updateViewport);
      window.visualViewport?.removeEventListener("resize", updateViewport);
      delete document.documentElement.dataset.appKeyboard;
      delete document.documentElement.dataset.appInstalled;
      installed.removeEventListener?.('change',syncPresentation);
    };
  }, []);

  useEffect(() => {
    // Do not reload active video/audio when a new worker becomes available.
    if (process.env.NODE_ENV !== "production" || !isSecureContext || !("serviceWorker" in navigator)) return;
    const timer = window.setTimeout(() => {
      void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => { /* App works without offline support. */ });
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    libraryDialog.current?.close();
  }, [pathname]);

  const openSearch = () => setSearchPath(pathname);
  return <>
    {offline && <div className="app-offline" role="status"><WifiOff size={16} />{fa ? "اتصال اینترنت قطع است؛ برای پخش و جستجو دوباره متصل شوید." : locale === "hi" ? "आप ऑफ़लाइन हैं। खोजने और चलाने के लिए इंटरनेट से जुड़ें।" : "You’re offline. Reconnect to search and play."}</div>}
    <nav className="app-mobile-nav" dir={fa ? "rtl" : "ltr"} data-theme={music ? "music" : "cinema"} data-hidden={hidden} aria-label={fa ? "منوی اصلی موبایل" : locale === "hi" ? "मोबाइल मेन्यू" : "Mobile navigation"}>
      <Link href={watching ? pathname.replace("/watch/", "/") : music ? "/music" : "/"} prefetch={false} aria-current={pathname === (music ? "/music" : "/") ? "page" : undefined}>
        <span className="app-nav-icon">{watching ? <ArrowRight /> : music ? <Music2 /> : <Film />}</span><span>{watching ? (fa ? "جزئیات" : locale === "hi" ? "जानकारी" : "Details") : music ? (fa ? "موسیقی" : locale === "hi" ? "संगीत" : "Music") : (fa ? "فیلم‌ها" : locale === "hi" ? "सिनेमा" : "Cinema")}</span>
      </Link>
      <button className="app-nav-search" type="button" aria-haspopup="dialog" aria-expanded={searchOpen} onClick={openSearch}><span className="app-nav-icon"><Search /></span><span>{fa ? "جستجو" : locale === "hi" ? "खोजें" : "Search"}</span></button>
      <WatchTogetherLauncher key={music ? "listen" : "watch"} locale={locale} placement="dock" experience={music ? "listen" : "watch"} />
      <Link className="app-nav-switch" href={music ? "/" : "/music"} prefetch={false} aria-label={music ? (fa ? "رفتن به سینما" : locale === "hi" ? "सिनेमा पर जाएँ" : "Switch to cinema") : (fa ? "رفتن به موسیقی" : locale === "hi" ? "संगीत पर जाएँ" : "Switch to music")}><span className="app-nav-icon">{music ? <Film /> : <Music2 />}<i aria-hidden="true" /></span><span>{music ? (fa ? "سینما" : locale === "hi" ? "सिनेमा" : "Cinema") : (fa ? "موسیقی" : locale === "hi" ? "संगीत" : "Music")}</span></Link>
      <button type="button" className="app-nav-library" aria-haspopup="dialog" aria-expanded={libraryOpen} onClick={() => { setLibraryOpen(true); libraryDialog.current?.showModal(); }}>
        <span className="app-nav-icon"><Library /></span><span>{fa ? "کتابخانه" : locale === "hi" ? "लाइब्रेरी" : "Library"}</span>
      </button>
    </nav>
    <dialog ref={libraryDialog} className="app-search-dialog app-library-dialog" data-theme={music ? "music" : "cinema"} dir={fa ? "rtl" : "ltr"} aria-labelledby="app-library-title" onClose={() => setLibraryOpen(false)} onClick={e => { if (e.target === e.currentTarget || (e.target as Element).closest("a[href]")) libraryDialog.current?.close(); }}>
      <header><div><small>{music ? (fa ? "دنیای موسیقی تو" : locale === "hi" ? "आपका संगीत" : "Your music space") : (fa ? "دنیای سینمای تو" : locale === "hi" ? "आपका सिनेमा" : "Your cinema space")}</small><h2 id="app-library-title">{fa ? "کتابخانه و دسترسی سریع" : locale === "hi" ? "लाइब्रेरी और शॉर्टकट" : "Library & shortcuts"}</h2></div><button autoFocus type="button" aria-label={fa ? "بستن" : locale === "hi" ? "बंद करें" : "Close"} onClick={() => libraryDialog.current?.close()}><X /></button></header>
      <div className="app-library-grid">
        {pathname !== "/" && <Link href="/kids"><Library /><strong>{fa ? "دنیای کودک" : locale === "hi" ? "बच्चों के लिए" : "Kids"}</strong><small>{fa ? "قصه، آموزش و تماشا با انتخاب والدین" : locale === "hi" ? "अभिभावकों की देखरेख में सीखें और खेलें" : "Learn and play with parent controls"}</small></Link>}
        <Link href={music ? "/music/artists" : "/browse"} prefetch={false}>{music ? <Users /> : <Film />}<strong>{music ? (fa ? "خواننده‌ها" : locale === "hi" ? "कलाकार" : "Artists") : (fa ? "فیلم و سریال" : locale === "hi" ? "फ़िल्में और सीरीज़" : "Movies & series")}</strong><small>{fa ? "کشف و مرور آرشیو" : locale === "hi" ? "पूरा संग्रह देखें" : "Explore the archive"}</small></Link>
        <Link href={music ? "/music/playlists" : "/browse?section=recent-films"} prefetch={false}>{music ? <ListMusic /> : <Library />}<strong>{music ? (fa ? "پلی‌لیست‌ها" : locale === "hi" ? "प्लेलिस्ट" : "Playlists") : (fa ? "تازه‌ها" : locale === "hi" ? "नई रिलीज़" : "New releases")}</strong><small>{music ? (fa ? "برای هر حال و هوا" : locale === "hi" ? "हर मूड के लिए" : "For every mood") : (fa ? "فیلم‌های جدید" : locale === "hi" ? "नई फ़िल्में" : "New movies")}</small></Link>
        <button type="button" onClick={() => { libraryDialog.current?.close(); openActivity("download"); }}><Download /><strong>{fa ? "دانلودها" : locale === "hi" ? "डाउनलोड" : "Downloads"}</strong><small>{fa ? "لینک‌های اخیر این مرورگر" : locale === "hi" ? "इस ब्राउज़र के हाल के लिंक" : "Recent links in this browser"}</small></button>
        <button type="button" onClick={() => { libraryDialog.current?.close(); openActivity(music?"music":"watch"); }}><History /><strong>{music?(fa?'موسیقی اخیر':locale === "hi" ? "हाल में सुना" : 'Recent music'):(fa ? "آخرین نمایش‌ها" : locale === "hi" ? "हाल में देखा" : "Recently watched")}</strong><small>{music?(fa?'آهنگ‌های دیده‌شده و پخش‌شده':locale === "hi" ? "देखे और सुने हुए गाने" : 'Viewed and played tracks'):(fa ? "از همان‌جا ادامه بده" : locale === "hi" ? "जहाँ छोड़ा था वहीं से देखें" : "Pick up where you left off")}</small></button>
      </div>
      <p className="app-search-tip">{fa ? "با دکمهٔ وسط منو اتاق بساز و لینک دعوت را برای دوستانت بفرست." : locale === "hi" ? "बीच के बटन से रूम बनाएँ और अपने दोस्तों को बुलाएँ।" : "Use the center button to create a room and invite your friends."}</p>
    </dialog>
    <ActivityDialog locale={locale} />
    {searchOpen && <DiscoverySearchDialog locale={locale} initialCategory={music ? "music" : "all"} onClose={() => setSearchPath(null)} />}
  </>;
}

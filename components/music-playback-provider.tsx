"use client";
import Link from "next/link";
import { Minimize2, Maximize2, Expand, X, ListMusic } from "lucide-react";
import { createContext, lazy, Suspense, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import { useMobilePlayer } from "./responsive-dialog";
import type { MusicTrack } from "@/lib/music-types";
import type { MusicPlaybackSettings } from "./music-player-engine";
import styles from "./music-refresh.module.css";
import playbackStyles from "./music-playback.module.css";
import {InstalledAppResume} from './installed-app-resume';
import {MUSIC_SESSION_KEY, markMusicIntent, type SavedMusicSession} from '@/lib/music-session';
import {appPageHref} from '@/lib/app-session';

export type MusicPlaybackRequest = { track: MusicTrack; queue?: MusicTrack[]; playRequest?: number; lyricsAutoOpen?: boolean; onTrackPlay?: (track: MusicTrack) => void; settings?: MusicPlaybackSettings; albumMode?: boolean };
const Engine = lazy(() => import("./music-player-engine").then(module => ({ default: module.MusicPlayerEngine })));
type PlayerSlot = { pathname: string; trackId: string };
const PlaybackContext = createContext<{
  play: (request: MusicPlaybackRequest) => void;
  attach: (node: HTMLDivElement, pathname: string, request: MusicPlaybackRequest) => () => void;
  attachedId: string | null;
  activeId: string;
  origin: string | null;
  playing: boolean;
  toggle: () => void;
  route: string;
} | null>(null);
export function useMusicPlayback() {
  const context = useContext(PlaybackContext);
  if (!context) throw new Error("Music playback provider is missing");
  return context;
}

function RouteIdentity({onChange}:{onChange:(href:string)=>void}) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useLayoutEffect(() => {
    const href=pathname+(search?"?"+search:"");
    onChange(appPageHref(href)||href);
  }, [pathname, search, onChange]);
  return null;
}

export function MusicPlaybackProvider({ children }: { children: ReactNode }) {
  const mobile = useMobilePlayer();
  const pathname = usePathname();
  const [route, setRoute] = useState(pathname);
  const [request, setRequest] = useState<(MusicPlaybackRequest & { origin: string; serial: number; started: boolean }) | null>(null);
  const [slot, setSlot] = useState<PlayerSlot | null>(null);
  const slotNode = useRef<HTMLDivElement | null>(null);
  const [expandedPath, setExpandedPath] = useState<string | null>(null);
  const [activeId, setActiveId] = useState("");
  const [playing, setPlaying] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);
  const container = useRef<HTMLDialogElement>(null);
  const hasRequest = Boolean(request);
  const currentId = request?.started ? activeId : request?.track.id;
  const canInline = Boolean(ready && request && slot && slot.pathname === route && (request.origin === route || slot.trackId === currentId));
  const inline = canInline && !minimized;

  const attach = useCallback((node: HTMLDivElement, slotPath: string, next: MusicPlaybackRequest) => {
    const entry = { pathname: slotPath, trackId: next.track.id };
    slotNode.current = node;
    setSlot(entry);
    // Browsing another track must never replace music that is already playing.
    setRequest(previous => previous?.started ? previous : { ...next, origin: slotPath, serial: 0, started: false });
    return () => { if (slotNode.current === node) slotNode.current = null; setSlot(current => current === entry ? null : current); };
  }, []);

  useLayoutEffect(() => {
    const host = container.current;
    const node = slotNode.current;
    if (!inline || immersive || !node || !host) return;
    let frame = 0;
    const place = () => {
      if (!node.isConnected) return;
      const rect = node.getBoundingClientRect();
      host.style.setProperty("--music-inline-x", `${rect.left + window.scrollX}px`);
      host.style.setProperty("--music-inline-y", `${rect.top + window.scrollY}px`);
      host.style.setProperty("--music-inline-width", `${rect.width}px`);
      const height = `${Math.ceil(host.getBoundingClientRect().height)}px`;
      if (node.style.height !== height) node.style.height = height;
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };
    // Keep the media DOM in the persistent layout. Only its position changes;
    // moving it between React portals would remount/restart audio and video.
    const observer = new ResizeObserver(schedule);
    observer.observe(node);
    observer.observe(host);
    observer.observe(document.body);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    place();
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      node.style.height = "";
    };
  }, [inline, immersive, slot]);
  useLayoutEffect(() => {
    const dialog = container.current;
    return () => {
      // Removing a media element alone need not stop its playback/network load.
      dialog?.querySelectorAll("audio,video").forEach(node => {
        const player = node as HTMLMediaElement;
        player.pause(); player.removeAttribute("src"); player.load();
      });
      if (dialog && "mediaSession" in navigator) navigator.mediaSession.metadata = null;
    };
  }, [hasRequest]);
  useLayoutEffect(() => {
    const dialog = container.current;
    if (!dialog || !hasRequest) return;
    if (immersive) {
      if (dialog.open) dialog.close();
      dialog.showModal();
      const overflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => { document.body.style.overflow = overflow; };
    }
    if (dialog.matches(":modal")) dialog.close();
    dialog.open = true;
  }, [immersive, hasRequest]);
  const play = useCallback((next: MusicPlaybackRequest) => {
    const origin = appPageHref(window.location.pathname + window.location.search) || window.location.pathname;
    setRequest(previous => ({ ...next, origin, serial: (previous?.serial ?? 0) + 1, started: true }));
    setExpandedPath(null); // Floating playback starts as a thin bar; expansion is explicit.
    setMinimized(false);
    setActiveId(next.track.id);
  }, []);
  const toggle = useCallback(() => {
    const media = container.current?.querySelector<HTMLMediaElement>("audio:not([data-automix-incoming]),video");
    if (!media) return;
    markMusicIntent(media, media.paused);
    if (media.paused) void media.play().catch(() => undefined);
    else media.pause();
  }, []);
  const restore = useCallback((saved:SavedMusicSession, tracks:MusicTrack[])=>{
    const track=tracks.find(t=>t.id===saved.id);if(!track)return;
    const queue=saved.queue.flatMap(id=>tracks.find(t=>t.id===id)??[]);
    const source=track.sources.find(s=>s.available!==false&&s.playback!==false&&s.provider===saved.provider&&s.quality===saved.quality);
    // A real user action while the metadata fetch was pending always wins.
    setRequest(previous=>previous?.started?previous:{track,queue,origin:saved.origin||'/music/'+track.id,serial:saved.playing?1:0,started:true,albumMode:saved.albumMode,
      settings:{trackId:track.id,position:saved.position,resumePlaying:saved.playing,sourceUrl:source?.url,volume:saved.volume,muted:saved.muted,rate:saved.rate,shuffle:saved.shuffle,repeat:saved.repeat}});
    setActiveId(previous=>previous||track.id);
  },[]);
  const compact = !inline && !immersive && expandedPath !== route;
  const close = () => {
    container.current?.querySelectorAll("audio,video").forEach(node => { const media = node as HTMLMediaElement; media.pause(); media.removeAttribute("src"); media.load(); });
    setRequest(null);
    setReady(false);
    setImmersive(false);
    setMinimized(false);
    setPlaying(false);
    setActiveId("");
    try{localStorage.removeItem(MUSIC_SESSION_KEY);}catch{}
  };
  const returnHref = request?.origin && appPageHref(request.origin);
  return <PlaybackContext.Provider value={{ play, attach, attachedId: canInline ? slot!.trackId : null, activeId: request?.started ? activeId : "", origin: request?.started ? request.origin : null, playing, toggle, route }}>
    <Suspense fallback={null}><RouteIdentity onChange={setRoute}/></Suspense>
    <Suspense fallback={null}><InstalledAppResume onMusic={restore}/></Suspense>
    {children}
    {request && typeof document !== "undefined" && createPortal(<dialog ref={container} id="persistent-music-player" open={!immersive}
      hidden={!ready || !inline && !request.started && !immersive} role={inline && !immersive ? "region" : "dialog"}
      onCancel={event => { event.preventDefault(); setImmersive(false); }}
      onPlay={event => { if (!(event.target as HTMLElement).hasAttribute("data-automix-incoming")) setPlaying(true); }}
      onPause={event => { if (!(event.target as HTMLElement).hasAttribute("data-automix-incoming")) setPlaying(false); }}
      className={`${styles.dock} ${compact ? styles.compact : ""} ${immersive ? styles.immersive : ""} ${inline && !immersive ? playbackStyles.inlineHost : ""}`}
      data-music-player-host data-music-inline={inline && !immersive || undefined} data-music-dock={!inline || immersive || undefined}
      data-music-compact={compact || undefined} data-immersive={immersive || undefined} data-media-theme="music" dir="rtl" aria-label="پخش‌کنندهٔ موسیقی">
      <header>{returnHref && returnHref !== `/music/${currentId}` && <Link href={returnHref} data-music-return onClick={() => {setImmersive(false);setMinimized(false);setExpandedPath(null);}} aria-label="بازگشت به فهرست پخش"><ListMusic size={17}/> فهرست پخش</Link>}<Link href={`/music/${currentId}`} onClick={() => {setImmersive(false);setMinimized(false);}}>آهنگ ↗</Link><span />
        {!immersive && <button type="button" onClick={() => setImmersive(true)} aria-label="نمای تمام‌صفحهٔ موسیقی و متن"><Expand size={18} /></button>}
        {(request.started || immersive) && <button type="button" onClick={() => { if (immersive) {setImmersive(false);return;} if (compact) {setMinimized(false);setImmersive(mobile && !canInline);setExpandedPath(route);} else {setMinimized(true);setExpandedPath(null);} }} aria-label={immersive ? "بازگشت به پلیر" : compact ? "بزرگ کردن پلیر" : "کوچک کردن پلیر"}>{compact ? <Maximize2 size={16} /> : <Minimize2 size={16} />}</button>}
        {!inline && <button type="button" onClick={close} aria-label="بستن و قطع موسیقی"><X size={18} /></button>}
      </header>
      <Suspense fallback={null}><Engine {...request} compact={compact} playbackOrigin={request.origin} onReady={markReady} inline={inline && !immersive} immersive={immersive} playRequest={request.serial} onTrackPlay={track => {
        setActiveId(track.id);
        setRequest(previous => previous && !previous.started ? { ...previous, started: true } : previous);
        request.onTrackPlay?.(track);
      }} /></Suspense>
    </dialog>, document.body)}
  </PlaybackContext.Provider>;
}

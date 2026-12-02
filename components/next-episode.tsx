"use client";

import { useEffect, useRef, useState, type RefObject } from 'react';
import { Play, X } from 'lucide-react';
import { nearEpisodeEnd, prefetchEpisodePrefix } from '@/lib/next-episode';
import { shouldWarmMedia, type MediaConnection } from '@/lib/media-warmup';
import type { VodLink } from '@/lib/types';
import styles from './next-episode.module.css';

const preference = 'sarvnema-autoplay-next';

/** Mounted per episode: seeking, replacing a source and opening menus never advance a stale timer. */
export function NextEpisode({mediaRef,next,time,duration,paused,suspended,onNext,fa}: {
  mediaRef: RefObject<HTMLVideoElement | null>; next: VodLink; time: number; duration: number;
  paused: boolean; suspended: boolean; onNext: () => void; fa: boolean;
}) {
  const [enabled,setEnabled] = useState(true);
  const [ended,setEnded] = useState(false);
  const [cancelled,setCancelled] = useState(false);
  const [seconds,setSeconds] = useState(5);
  const [visible,setVisible] = useState(true);
  const callback = useRef(onNext), fired = useRef(false), warmed = useRef(new Set<string>());
  useEffect(() => { callback.current = onNext; });
  useEffect(() => {
    let mounted=true;
    const sync = () => setVisible(document.visibilityState !== 'hidden');
    queueMicrotask(() => { if(!mounted)return; try { setEnabled(localStorage.getItem(preference) !== 'off'); } catch { /* Private mode. */ } sync(); });
    document.addEventListener('visibilitychange',sync);
    return () => { mounted=false; document.removeEventListener('visibilitychange',sync); };
  },[]);
  // Ref changes with the selected quality as well as episodes.
  useEffect(() => {
    const media = mediaRef.current;
    if (!media) return;
    const finish = () => { if(media !== mediaRef.current) return; setEnded(true); setSeconds(5); };
    const resume = () => { setEnded(false); setSeconds(5); fired.current=false; };
    media.addEventListener('ended',finish); media.addEventListener('seeking',resume); media.addEventListener('play',resume);
    return () => { media.removeEventListener('ended',finish); media.removeEventListener('seeking',resume); media.removeEventListener('play',resume); };
  },[mediaRef]);
  useEffect(() => {
    if (!ended || !enabled || cancelled || suspended || !visible) return;
    if (seconds === 0) {
      if (!fired.current) { fired.current=true; callback.current(); }
      return;
    }
    const timer = setTimeout(() => setSeconds(value => Math.max(0,value-1)),1000);
    return () => clearTimeout(timer);
  },[ended,enabled,cancelled,suspended,visible,seconds]);
  const warm = enabled && !cancelled && !paused && !suspended && visible && nearEpisodeEnd(time,duration,60);
  useEffect(() => {
    const connection = (navigator as Navigator & {connection?: MediaConnection & EventTarget}).connection;
    if (!warm || !shouldWarmMedia(connection) || warmed.current.has(next.url)) return;
    const controller = new AbortController();
    warmed.current.add(next.url);
    const cancel = () => { if (!shouldWarmMedia(connection,document.visibilityState!=='hidden')) controller.abort(); };
    document.addEventListener('visibilitychange',cancel); connection?.addEventListener?.('change',cancel);
    const timer = setTimeout(() => controller.abort(),8000);
    void prefetchEpisodePrefix(next.url,controller.signal).catch(() => {}).finally(() => clearTimeout(timer));
    return () => { controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange',cancel); connection?.removeEventListener?.('change',cancel); };
  },[warm,next.url]);
  if (cancelled || suspended || (!ended && (!nearEpisodeEnd(time,duration) || paused))) return null;
  return <aside className={styles.card} dir={fa?'rtl':'ltr'} data-next-episode aria-label={fa?'قسمت بعدی':'Up next'}>
    <button className={styles.close} type="button" onClick={() => setCancelled(true)} aria-label={fa?'لغو پخش خودکار این قسمت':'Cancel next episode'}><X size={16}/></button>
    <div><small>{ended && enabled ? fa?`پخش بعدی تا ${seconds} ثانیه`:`Up next in ${seconds}s`:fa?'قسمت بعدی':'Up next'}</small>
      <strong>{fa?`فصل ${next.season} · قسمت ${next.episode}`:`Season ${next.season} · Episode ${next.episode}`}</strong></div>
    <button type="button" className={styles.play} data-play-next onClick={() => { fired.current=true; callback.current(); }}><Play size={16} fill="currentColor"/>{fa?'پخش بعدی':'Play next'}</button>
    <label><input type="checkbox" checked={enabled} onChange={e => { setEnabled(e.target.checked); setSeconds(5); try { localStorage.setItem(preference,e.target.checked?'on':'off'); } catch {} }}/>{fa?'پخش خودکار':'Autoplay'}</label>
  </aside>;
}

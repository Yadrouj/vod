"use client";

import { useEffect, useRef, useState, type RefObject } from 'react';
import { Play, X } from 'lucide-react';
import { nearEpisodeEnd, prefetchEpisodePrefix, trailerAt } from '@/lib/next-episode';
import { shouldWarmMedia, type MediaConnection } from '@/lib/media-warmup';
import type { VodLink } from '@/lib/types';
import styles from './next-episode.module.css';

const preference = 'sarvnema-autoplay-next';
type Preview = { title: string; summary: string | null; image: string | null; position?: string; fit?: 'cover'|'contain' };

type Props = {
  mediaRef: RefObject<HTMLVideoElement | null>; itemId?: string; next?: VodLink; time: number; duration: number;
  paused: boolean; suspended: boolean; onNext: () => void; fa: boolean;
};

export function NextEpisode(props: Props & { onSeek:(value:string)=>void }) {
  const {mediaRef,next,fa,paused,suspended} = props;
  const [marker,setMarker] = useState<ReturnType<typeof trailerAt>>(null);
  useEffect(() => {
    const video = mediaRef.current;
    if (!video) return;
    const tracks = video.textTracks;
    const enabled = new Set<TextTrack>();
    const read = () => {
      const found = trailerAt(tracks,video.currentTime,video.duration);
      setMarker(previous => found?.end === previous?.end ? previous : found);
    };
    const prepare = () => {
      for (const track of Array.from(tracks)) {
        if (track.kind === 'chapters' && track.mode === 'disabled') {
          track.mode = 'hidden';
          enabled.add(track);
        }
      }
      read();
    };
    prepare();
    tracks.addEventListener('addtrack',prepare);
    tracks.addEventListener('change',read);
    video.addEventListener('timeupdate',read);
    video.addEventListener('seeking',read);
    return () => {
      tracks.removeEventListener('addtrack',prepare);
      tracks.removeEventListener('change',read);
      video.removeEventListener('timeupdate',read);
      video.removeEventListener('seeking',read);
      for (const track of enabled) if (track.mode === 'hidden') track.mode = 'disabled';
    };
  },[mediaRef]);
  if (next) return <UpNext {...props} next={next} trailer={Boolean(marker)}/>;
  if (!marker?.end || paused || suspended) return null;
  return <button type="button" className={styles.skip} onClick={() => props.onSeek(String(marker.end))}>
    {fa?'رد کردن پیش‌نمایش':'Skip trailer'}
  </button>;
}

/** Mounted per episode: seeking, replacing a source and opening menus never advance a stale timer. */
function UpNext({mediaRef,itemId,next,time,duration,paused,suspended,onNext,fa,trailer}: Props & {next:VodLink;trailer:boolean}) {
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
  const approaching = trailer || nearEpisodeEnd(time,duration,60);
  const warm = enabled && !cancelled && !paused && !suspended && visible && approaching;
  const path = itemId && /^tt\d+$/.test(itemId) ? `${itemId}/${next.season}/${next.episode}` : null;
  const wantPreview = !cancelled && visible && (ended || approaching);
  const [detail,setDetail] = useState<{ path:string; data:Preview } | null>(null);
  useEffect(() => {
    if (!wantPreview || !path || detail?.path === path) return;
    const controller = new AbortController();
    void fetch('/api/episode-preview/'+path, { signal: controller.signal }).then(async response => {
      if (!response.ok) return;
      const data: Preview = await response.json();
      if (!controller.signal.aborted) setDetail({path,data});
    }).catch(() => { /* Keep the episode number and controls available offline. */ });
    return () => controller.abort();
  }, [wantPreview,path,detail?.path]);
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
  if (cancelled || suspended || (!ended && ((!trailer && !nearEpisodeEnd(time,duration)) || paused))) return null;
  const preview = detail && detail.path === path ? detail.data : null;
  const fallback = path ? '/api/episode-art/'+path : null;
  const art = preview?.image || fallback;
  const number = fa?`فصل ${next.season} · قسمت ${next.episode}`:`Season ${next.season} · Episode ${next.episode}`;
  return <aside className={styles.card} dir={fa?'rtl':'ltr'} data-next-episode aria-label={fa?'قسمت بعدی':'Up next'}>
    <button className={styles.close} type="button" onClick={() => setCancelled(true)} aria-label={fa?'لغو پخش خودکار این قسمت':'Cancel next episode'}><X size={16}/></button>
    <div className={styles.preview}>
      <div className={styles.art}><span dir="ltr">S{next.season} · E{next.episode}</span>
        {/* Episode images may be local mirror routes or custom stills. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {art && <img key={art} src={art} alt="" style={{objectFit:preview?.fit,objectPosition:preview?.position}} onError={e=>{
          const img=e.currentTarget;
          if(fallback && img.getAttribute('src')!==fallback) img.src=fallback; else img.hidden=true;
        }}/>}
      </div>
      <div className={styles.copy}><small>{ended && enabled ? fa?`پخش بعدی تا ${seconds} ثانیه`:`Up next in ${seconds}s`:fa?'قسمت بعدی':'Up next'}{preview?.title && <> · {number}</>}</small>
        <strong dir="auto">{preview?.title || number}</strong>
        {preview?.summary && <p dir="auto">{preview.summary}</p>}
      </div>
    </div>
    <button type="button" className={styles.play} data-play-next onClick={() => { fired.current=true; callback.current(); }}><Play size={16} fill="currentColor"/>{trailer && !ended ? fa?'رد کردن و پخش بعدی':'Skip preview & play next':fa?'پخش بعدی':'Play next'}</button>
    <label><input type="checkbox" checked={enabled} onChange={e => { setEnabled(e.target.checked); setSeconds(5); try { localStorage.setItem(preference,e.target.checked?'on':'off'); } catch {} }}/>{fa?'پخش خودکار':'Autoplay'}</label>
  </aside>;
}

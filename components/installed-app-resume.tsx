'use client';
import {useEffect, useRef} from 'react';
import {usePathname, useRouter, useSearchParams} from 'next/navigation';
import {APP_PAGE_KEY, appPageHref, appLaunchTarget, installedWebApp, readAppPage, type SavedAppPage} from '@/lib/app-session';
import {MUSIC_SESSION_KEY, canRestoreMusic, readMusicSession, type SavedMusicSession} from '@/lib/music-session';
import type {MusicTrack} from '@/lib/music-types';

const booted = new WeakSet<Document>();
type Boot = {installed:boolean; target:SavedAppPage|null; music:SavedMusicSession|null};
export function InstalledAppResume({onMusic}:{onMusic:(saved:SavedMusicSession, tracks:MusicTrack[])=>void}) {
  const router=useRouter(),pathname=usePathname(),query=useSearchParams().toString();
  const boot=useRef<Boot|null>(null),pending=useRef<SavedAppPage|null>(null);
  useEffect(()=>{
    if(!boot.current){
      const installed=installedWebApp(navigator,matchMedia('(display-mode: standalone)').matches);
      let saved:SavedAppPage|null=null,music:SavedMusicSession|null=null;
      const initial=location.pathname+location.search+location.hash;
      if(installed&&!booted.has(document))try{
        saved=readAppPage(localStorage.getItem(APP_PAGE_KEY));
        if(canRestoreMusic(initial,saved?.href??null))music=readMusicSession(localStorage.getItem(MUSIC_SESSION_KEY));
      }catch{/* Private browsing must remain usable. */}
      const navigation=(performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined)?.type??'navigate';
      boot.current={installed,music,target:appLaunchTarget({installed,href:initial,referrer:document.referrer,navigation,saved})};
      booted.add(document);
    }
    const state=boot.current;
    if(!state.installed)return;
    const controller=new AbortController();
    pending.current=state.target;
    if(state.target&&appPageHref(location.pathname+location.search+location.hash)!==state.target.href)router.replace(state.target.href,{scroll:false});
    if(state.music){
      const saved=state.music;
      const ids=[saved.id,...saved.queue.filter(id=>id!==saved.id)].slice(0,80);
      void fetch('/api/music/tracks?ids='+encodeURIComponent(ids.join(',')),{credentials:'same-origin',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])})
        .then(r=>{if(!r.ok)throw Error('Resume unavailable');return r.json();})
        .then(data=>{if(!controller.signal.aborted&&Array.isArray(data.tracks))onMusic(saved,data.tracks.filter((t:MusicTrack)=>t&&ids.includes(t.id)&&t.kind==='track'&&Array.isArray(t.sources)&&Array.isArray(t.artists)));})
        .catch(()=>{/* Keep the checkpoint for the next launch, never reset the page or current player. */});
    }
    let timer:ReturnType<typeof setTimeout>|undefined;
    const save=()=>{
      const href=appPageHref(location.pathname+location.search+location.hash);
      if(!href||pending.current)return;
      try{localStorage.setItem(APP_PAGE_KEY,JSON.stringify({version:1,href,x:scrollX,y:scrollY,at:Date.now()}));}catch{}
    };
    const scroll=()=>{if(!timer)timer=setTimeout(()=>{timer=undefined;save();},800);};
    const visibility=()=>{if(document.hidden)save();};
    window.addEventListener('pagehide',save);window.addEventListener('hashchange',save);window.addEventListener('scroll',scroll,{passive:true});
    document.addEventListener('visibilitychange',visibility);
    return()=>{controller.abort();if(timer)clearTimeout(timer);window.removeEventListener('pagehide',save);window.removeEventListener('hashchange',save);window.removeEventListener('scroll',scroll);document.removeEventListener('visibilitychange',visibility);};
  },[router,onMusic]);
  useEffect(()=>{
    if(!boot.current?.installed)return;
    const href=appPageHref(location.pathname+location.search+location.hash);
    if(!href || pending.current&&pending.current.href!==href)return;
    const saved=pending.current;pending.current=null;
    const frame=requestAnimationFrame(()=>{
      if(saved&&!location.hash)window.scrollTo({left:saved.x,top:saved.y,behavior:'instant'});
      try{localStorage.setItem(APP_PAGE_KEY,JSON.stringify({version:1,href,x:scrollX,y:scrollY,at:Date.now()}));}catch{}
    });
    return()=>cancelAnimationFrame(frame);
  },[pathname,query]);
  return null;
}

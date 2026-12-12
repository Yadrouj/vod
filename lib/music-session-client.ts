import {installedWebApp,isIOSDevice} from './app-session';
import {MUSIC_SESSION_KEY, MUSIC_INTENT_EVENT, readMusicSession, type SavedMusicSession} from './music-session';

/** One existing audio element, no hidden/silent player or background polling. */
export function attachMusicSession(player:HTMLMediaElement, snapshot:()=>Omit<SavedMusicSession,'version'|'position'|'playing'|'volume'|'rate'|'muted'|'at'>, options:{restored?:boolean; playing?:boolean; onBlocked?:()=>void}={}) {
  if(!installedWebApp(navigator,matchMedia('(display-mode: standalone)').matches)&&!isIOSDevice(navigator))return ()=>{};
  let saved:SavedMusicSession|null=null;
  try{saved=readMusicSession(localStorage.getItem(MUSIC_SESSION_KEY));}catch{}
  const same=saved?.id===snapshot().id;
  let started=options.restored===true || !player.paused || options.playing===true;
  let intent=!player.paused || started&&(same?saved!.playing:options.playing===true);
  let lastWrite=0,attempting=false,disposed=false;
  const save=(force=false)=>{
    if(!started || !player.readyState || !Number.isFinite(player.currentTime))return;
    const now=Date.now();if(!force&&now-lastWrite<3000)return;lastWrite=now;
    const state=readMusicSession(JSON.stringify({...snapshot(),version:1,at:now,position:player.currentTime,playing:intent,volume:player.volume,rate:player.playbackRate,muted:player.muted}));
    if(state)try{localStorage.setItem(MUSIC_SESSION_KEY,JSON.stringify(state));}catch{/* Storage is optional. */}
  };
  const progress=()=>save();
  const playing=()=>{started=true;intent=true;save(true);};
  const pause=()=>{if(!document.hidden)intent=false;save(true);};
  const ended=()=>{intent=false;save(true);};
  const explicit=(event:Event)=>{const value=(event as CustomEvent<{playing?:boolean}>).detail?.playing;if(typeof value==='boolean'){intent=value;save(true);}};
  const resume=()=>{
    if(document.hidden || !started || !intent || !player.paused || player.ended || player.error || attempting || disposed)return;
    attempting=true;
    // Returning to the same document must not load(), change src or reset time.
    void player.play().catch(()=>{if(!disposed)options.onBlocked?.();}).finally(()=>{attempting=false;});
  };
  const visibility=()=>{save(true);if(!document.hidden)resume();};
  const hide=()=>save(true);
  player.addEventListener('timeupdate',progress);player.addEventListener('playing',playing);player.addEventListener('pause',pause);
  player.addEventListener('ended',ended);player.addEventListener('error',ended);player.addEventListener(MUSIC_INTENT_EVENT,explicit);
  document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',hide);window.addEventListener('pageshow',resume);
  return ()=>{disposed=true;player.removeEventListener('timeupdate',progress);player.removeEventListener('playing',playing);player.removeEventListener('pause',pause);
    player.removeEventListener('ended',ended);player.removeEventListener('error',ended);player.removeEventListener(MUSIC_INTENT_EVENT,explicit);
    document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',resume);};
}

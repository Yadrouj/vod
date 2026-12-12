import {freshAppState, appPageHref} from './app-session';
export const MUSIC_SESSION_KEY = 'sarvnema:music-session:v1';
export const MUSIC_INTENT_EVENT = 'sarvnema:music-intent';
export const musicSessionId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{1,100}$/.test(id);
export type SavedMusicSession = {
  version:1; id:string; queue:string[]; position:number; playing:boolean;
  volume:number; muted:boolean; rate:number; shuffle:boolean; repeat:'off'|'one'|'all';
  quality?:string; provider?:string; origin?:string; albumMode:boolean; at:number;
};
export function readMusicSession(raw:string|null, now=Date.now()):SavedMusicSession|null {
  try {
    const row=JSON.parse(raw||'null');
    if(!row || row.version!==1 || !musicSessionId(row.id) || !freshAppState(row.at,now) || !Number.isFinite(row.position) || row.position<0 || row.position>86400 || typeof row.playing!=='boolean')return null;
    const rawQueue:unknown[]=Array.isArray(row.queue)?row.queue:[];
    const queue=[...new Set<string>(rawQueue.filter(musicSessionId))].slice(0,79);
    if(!queue.includes(row.id))queue.push(row.id);
    const bound=(value:unknown,lo:number,hi:number,fallback:number)=>typeof value==='number'&&Number.isFinite(value)?Math.min(hi,Math.max(lo,value)):fallback;
    return {version:1,id:row.id,queue,position:row.position,playing:row.playing,at:row.at,
      volume:bound(row.volume,0,1,.9),rate:bound(row.rate,.5,2,1),muted:row.muted===true,shuffle:row.shuffle===true,
      repeat:['one','all'].includes(row.repeat)?row.repeat:'off',albumMode:row.albumMode===true,
      ...(typeof row.origin==='string'&&appPageHref(row.origin)?{origin:appPageHref(row.origin)!}:{}),
      ...(typeof row.quality==='string'&&row.quality.length<=80?{quality:row.quality}:{}),
      ...(typeof row.provider==='string'&&/^[\w-]{1,50}$/.test(row.provider)?{provider:row.provider}:{})};
  }catch{return null;}
}
export function canRestoreMusic(href:string, savedPage:string|null) {
  return href==='/' || (!href.startsWith('/s/') && appPageHref(href)===savedPage);
}
export function markMusicIntent(player: HTMLMediaElement, playing:boolean) {
  player.dispatchEvent(new CustomEvent(MUSIC_INTENT_EVENT,{detail:{playing}}));
}

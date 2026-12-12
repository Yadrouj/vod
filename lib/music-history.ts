import {musicSessionId} from './music-session';
import type {MusicTrack} from './music-types';
export const MUSIC_HISTORY_KEY='sarvnema:music-history:v1';
export const MUSIC_HISTORY_EVENT='sarvnema:music-history';
export type MusicHistoryEntry={id:string; title:string; artist:string; cover:string|null; at:number};
export type MusicHistory={viewed:MusicHistoryEntry[];played:MusicHistoryEntry[]};
export function parseMusicHistory(raw:string|null,now=Date.now()):MusicHistory{
  const rows=(value:unknown):MusicHistoryEntry[]=>{
    if(!Array.isArray(value))return [];
    const seen=new Set<string>();
    return value.filter((e):e is MusicHistoryEntry=>!!e&&musicSessionId(e.id)&&typeof e.title==='string'&&e.title.length<=220&&typeof e.artist==='string'&&e.artist.length<=220&&Number.isFinite(e.at)&&now-e.at>=-300000&&now-e.at<30*86400000)
      .sort((a,b)=>b.at-a.at).filter(e=>!seen.has(e.id)&&!!seen.add(e.id)).slice(0,50)
      .map(e=>({...e,cover:typeof e.cover==='string'&&e.cover.length<1500&&(/^(?:https:\/\/|\/(?!\/))/.test(e.cover))?e.cover:null}));
  };
  try{const v=JSON.parse(raw||'null');return {viewed:rows(v?.viewed),played:rows(v?.played)};}catch{return {viewed:[],played:[]};}
}
export function readMusicHistory(){try{return parseMusicHistory(localStorage.getItem(MUSIC_HISTORY_KEY));}catch{return parseMusicHistory(null);}}
export function saveMusicHistory(value:MusicHistory){try{localStorage.setItem(MUSIC_HISTORY_KEY,JSON.stringify(value));}catch{}window.dispatchEvent(new Event(MUSIC_HISTORY_EVENT));}
export function recordMusicHistory(kind:keyof MusicHistory,track:MusicTrack){
  const entry:MusicHistoryEntry={id:track.id,title:(track.persianTitle||track.title).slice(0,220),artist:track.artists.map(a=>a.name).join('، ').slice(0,220),cover:track.coverUrl,at:Date.now()};
  const history=readMusicHistory();history[kind]=[entry,...history[kind].filter(e=>e.id!==entry.id)].slice(0,50);saveMusicHistory(history);
}

'use client';
import Link from 'next/link';
import {Play,X} from 'lucide-react';
import {useEffect,useState} from 'react';
import {MUSIC_HISTORY_EVENT,readMusicHistory,saveMusicHistory,type MusicHistoryEntry} from '@/lib/music-history';
import {sizedImageUrl} from '@/lib/image-url';
import styles from './music-history-list.module.css';
export function MusicHistoryList({kind,fa}:{kind:'played'|'viewed';fa:boolean}){
  const [rows,setRows]=useState<MusicHistoryEntry[]>([]);
  useEffect(()=>{const read=()=>setRows(readMusicHistory()[kind]);read();window.addEventListener(MUSIC_HISTORY_EVENT,read);window.addEventListener('storage',read);return()=>{window.removeEventListener(MUSIC_HISTORY_EVENT,read);window.removeEventListener('storage',read);};},[kind]);
  const remove=(id?:string)=>{const h=readMusicHistory();h[kind]=id?h[kind].filter(e=>e.id!==id):[];saveMusicHistory(h);};
  return <section className={styles.history} data-music-history={kind}>
    {rows.length>0&&<button type="button" className={styles.clear} onClick={()=>remove()}>{fa?'پاک کردن این فهرست':'Clear this list'}</button>}
    {!rows.length&&<p>{fa?'هنوز آهنگی در این فهرست نیست؛ موسیقی‌ای را باز کن یا پخش کن.':'No tracks yet. Open or play some music.'}</p>}
    <ul>{rows.map(row=><li key={row.id}>
      <Link href={'/music/'+row.id+(kind==='played'?'?play=1':'')} prefetch={false}>
        {row.cover?<img src={sizedImageUrl(row.cover,120)||row.cover} alt="" loading="lazy" decoding="async"/>:<span className={styles.art}><Play size={18}/></span>}
        <span><strong dir="auto">{row.title}</strong><small dir="auto">{row.artist}</small></span><Play size={17} aria-hidden="true"/>
      </Link>
      <button type="button" aria-label={fa?`حذف ${row.title} از سابقه`:`Remove ${row.title} from history`} onClick={()=>remove(row.id)}><X size={17}/></button>
    </li>)}</ul>
  </section>;
}

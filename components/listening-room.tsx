import Link from 'next/link';
import {ArrowUpLeft,Disc3} from 'lucide-react';
import editions from '@/lib/data/listening-room.json';
import {mirroredImageUrl} from '@/lib/image-url';
import styles from './listening-room.module.css';

export const roomMoods = [...new Set(editions.playlists.map(p=>p.mood))];
export function RelatedEditions({artist,track}:{artist?:string;track?:string}){
  const matches=editions.playlists.filter(p=>track?p.trackIds.includes(track):artist&&p.artists.includes(artist)).slice(0,5);
  if(!matches.length)return null;
  return <nav className="music-in-editions" aria-label="میکس‌های مرتبط"><small>{track?'این قطعه را در این میکس بشنو':'این صدا در اتاق شنیدن'}</small>
    {matches.map(p=><Link key={p.id} href={'/music/collections/'+p.id} prefetch={false}>{p.title} <ArrowUpLeft size={15}/></Link>)}</nav>;
}
export function ListeningRoom({mood,all=false}:{mood?:string;all?:boolean}){
  const groups=roomMoods.filter(m=>!mood||m===mood);
  return <section className={styles.room} dir="rtl" aria-label="اتاق شنیدن">
    <header><div><small>انتخاب موسیقی سرونما</small><h2>اتاق شنیدن</h2></div>
      {!all&&<Link href="/music/collections?room=1">همهٔ {editions.playlists.length.toLocaleString('fa-IR')} میکس <ArrowUpLeft size={17}/></Link>}</header>
    <nav aria-label="فضای شنیدن">{roomMoods.map(m=><Link key={m} aria-current={m===mood?'page':undefined} href={'/music/collections?room=1&mood='+encodeURIComponent(m)}>{m}</Link>)}</nav>
    <div className={styles.editions}>{groups.flatMap((m,i)=>editions.playlists.filter(p=>p.mood===m).slice(0,all?undefined:1).map((p)=>
      <Link key={p.id} className={styles.edition} data-tone={i%5} href={'/music/collections/'+p.id} prefetch={false}>
        <div className={styles.sleeve} aria-hidden="true">{p.covers[0]&&<img src={mirroredImageUrl(p.covers[0])} loading="lazy" alt=""/>}<span>{p.mood}</span><Disc3 size={22}/></div>
        <div className={styles.label}><small>{p.trackIds.length.toLocaleString('fa-IR')} قطعه</small><h3>{p.title}</h3><p>{p.artists.join('، ')}</p></div>
      </Link>))}</div>
  </section>;
}

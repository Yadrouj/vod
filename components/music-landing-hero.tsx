"use client";
import Link from 'next/link';
import { ArrowLeft, Play, Radio, Disc3 } from 'lucide-react';
import { useState } from 'react';
import { SearchSuggest } from '@/components/search-suggest';
import { mirroredImageUrl } from '@/lib/image-url';
import styles from './iranian-music-hero.module.css';
import { YaldaOrnament } from './yalda-ornament';
export type MusicHeroTrack={id:string;title:string;persianTitle:string;coverUrl:string|null;kind:'track'|'video'|'album';artists:Array<{name:string}>};
export type MusicArchiveStats={tracks:number;artists:number;videos:number};
type Props={tracks:MusicHeroTrack[];archiveStats?:MusicArchiveStats;initialQuery?:string;initialKind?:string;iranian?:boolean};
export function MusicLandingHero({tracks,archiveStats,initialQuery='',initialKind='all',iranian=true}:Props){
 const [index,setIndex]=useState(0),track=tracks[index%Math.max(1,tracks.length)];
 const title=track?.persianTitle||track?.title||'موسیقی سرونما',artist=track?.artists.map(a=>a.name).join(' · ')||'';
 return <section data-music-hero data-search-mode={!iranian||undefined} className={styles.hero} aria-label="کشف موسیقی" dir="rtl">
  <div className={styles.copy}><span className={styles.kicker}><Radio size={18}/> استودیوی موسیقی سرونما</span>
   <h1>{iranian ? 'نوبتِ شنیدنه.' : 'جست‌وجوی موسیقی'}</h1>
   {iranian && <p>یک صدا پیدا کن، یا بگذار یک میکس کامل همراهت بماند.</p>}
   <form className={styles.search} action="/music" role="search">
    <SearchSuggest defaultValue={initialQuery} placeholder="نام آهنگ، خواننده یا آلبوم…" locale="fa" endpoint="/api/music/search" hrefForItem={item=>'/music/'+item.imdbCode} viewAllHref={q=>'/music?q='+encodeURIComponent(q)} portal maxItems={10}/>
    <select name="kind" defaultValue={initialKind} aria-label="نوع محتوا"><option value="all">همه</option><option value="track">آهنگ</option><option value="video">موزیک‌ویدیو</option></select><button type="submit">جست‌وجو</button>
   </form>
   {iranian&&<Link className={styles.editionsLink} href="/music/collections?room=1">میکس‌های اتاق شنیدن <ArrowLeft size={17}/></Link>}
  </div>
  {track&&<div className={styles.feature}>
   <Link className={styles.art} data-yalda-hero-cover href={'/music/'+track.id} aria-label={'پخش '+title}><Disc3 size={90} className={styles.fallbackDisc} aria-hidden/>{track.coverUrl&&<img key={track.id} src={mirroredImageUrl(track.coverUrl)} alt="" onError={e=>{e.currentTarget.hidden=true}} fetchPriority="high" decoding="async"/>}<span className={styles.play}><Play fill="currentColor" size={28}/></span><span className={styles.artLabel}>انتخاب برای شنیدن</span><YaldaOrnament id={track.id}/></Link>
   <div className={styles.caption}><div><Link href={'/music/'+track.id}><strong>{title}</strong></Link><span>{artist}</span></div>{tracks.length>1&&<button onClick={()=>setIndex(i=>(i+1)%tracks.length)} type="button" aria-label="انتخاب قطعه بعدی"><bdi>{String(index+1).padStart(2,'0')} / {String(tracks.length).padStart(2,'0')}</bdi> ←</button>}</div>
  </div>}
  {archiveStats&&<p className={styles.archive}>{archiveStats.tracks.toLocaleString('fa-IR')} آهنگ در آرشیو · {archiveStats.artists.toLocaleString('fa-IR')} هنرمند</p>}
 </section>;
}

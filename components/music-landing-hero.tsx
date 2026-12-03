"use client";
import Link from 'next/link';
import { Play, Headphones, Disc3, Library, Users, ListMusic } from 'lucide-react';
import { useState } from 'react';
import { SearchSuggest } from '@/components/search-suggest';
import { mirroredImageUrl } from '@/lib/image-url';
import styles from './iranian-music-hero.module.css';
export type MusicHeroTrack={id:string;title:string;persianTitle:string;coverUrl:string|null;kind:'track'|'video'|'album';artists:Array<{name:string}>};
export type MusicArchiveStats={tracks:number;artists:number;videos:number};
type Props={tracks:MusicHeroTrack[];archiveStats?:MusicArchiveStats;initialQuery?:string;initialKind?:string;iranian?:boolean};
const moods=[['north-road','جاده شمال'],['friendship','رفاقت و دوستی'],['northern','شمالی'],['kurdish','کردی'],['lori','لری'],['rain','بارونی']];
export function MusicLandingHero({tracks,archiveStats,initialQuery='',initialKind='all',iranian=true}:Props){
 const [index,setIndex]=useState(0),track=tracks[index%Math.max(1,tracks.length)];
 const title=track?.persianTitle||track?.title||'موسیقی سرونما',artist=track?.artists.map(a=>a.name).join(' · ')||'';
 return <section data-search-mode={!iranian||undefined} className={styles.hero} aria-label="کشف موسیقی" dir="rtl">
  <div className={styles.copy}><span className={styles.kicker}><Headphones size={17}/> سرونما موزیک</span>
   <h1>{iranian ? 'امروز چی گوش بدیم؟' : 'جست‌وجوی موسیقی'}</h1>
   <form className={styles.search} action="/music" role="search">
    <SearchSuggest defaultValue={initialQuery} placeholder="نام آهنگ، خواننده یا آلبوم…" locale="fa" endpoint="/api/music/search" hrefForItem={item=>'/music/'+item.imdbCode} viewAllHref={q=>'/music?q='+encodeURIComponent(q)} portal maxItems={10}/>
    <select name="kind" defaultValue={initialKind} aria-label="نوع محتوا"><option value="all">همه</option><option value="track">آهنگ</option><option value="video">موزیک‌ویدیو</option></select><button type="submit">جست‌وجو</button>
   </form>
   {iranian&&<><nav className={styles.shortcuts} aria-label="بخش‌های موسیقی"><Link href="/music/collections"><Library size={18}/>مجموعه‌ها</Link><Link href="/music/artists"><Users size={18}/>هنرمندان</Link><Link href="/music/playlists"><ListMusic size={18}/>فهرست‌های من</Link></nav>
   <nav className={styles.moods} aria-label="حال‌وهوای موسیقی ایرانی">{moods.map(([id,label])=><Link key={id} href={'/music/collections/iranian-'+id} prefetch={false}>{label}</Link>)}</nav></>}
  </div>
  {track&&<div className={styles.feature}>
   <Link className={styles.art} href={'/music/'+track.id} aria-label={'پخش '+title}>{track.coverUrl?<img src={mirroredImageUrl(track.coverUrl)} alt={title} fetchPriority="high" decoding="async"/>:<Disc3 size={90}/>}<span className={styles.play}><Play fill="currentColor" size={28}/></span><span className={styles.artLabel}>انتخاب برای شنیدن</span></Link>
   <div className={styles.caption}><div><Link href={'/music/'+track.id}><strong>{title}</strong></Link><span>{artist}</span></div>{tracks.length>1&&<button onClick={()=>setIndex(i=>(i+1)%tracks.length)} type="button" aria-label="انتخاب قطعه بعدی">بعدی</button>}</div>
  </div>}
  {archiveStats&&<p className={styles.archive}>{archiveStats.tracks.toLocaleString('fa-IR')} آهنگ در آرشیو · {archiveStats.artists.toLocaleString('fa-IR')} هنرمند</p>}
 </section>;
}

"use client";
import {Disc3,Info,ListMusic,Pause,Play,Search,Shuffle} from 'lucide-react';
import Link from 'next/link';
import {useEffect,useMemo,useState} from 'react';
import {MusicPlayer} from '@/components/music-player';
import {useMusicPlayback} from '@/components/music-playback-provider';
import type {MusicTrack} from '@/lib/music-types';
import {mirroredImageUrl} from '@/lib/image-url';
import styles from './album-library.module.css';
import {albumTracks} from '@/lib/album-library';
import {searchText} from '@/lib/typo-search';
import {YaldaOrnament} from './yalda-ornament';
const title=(t:MusicTrack)=>(t.persianTitle||t.title).replace(/^دانلود\s+(?:آهنگ\s+)?(?:جدید\s+)?/,'').trim();
export function MusicArtistPlaylist({artistName,tracks:allTracks,onTrackPlay}:{artistName:string;tracks:MusicTrack[];onTrackPlay?:(track:MusicTrack)=>void}){
 const playback=useMusicPlayback();
 const audioTracks=useMemo(()=>albumTracks(allTracks,'audio'),[allTracks]),videoTracks=useMemo(()=>albumTracks(allTracks,'video'),[allTracks]);
 const[mediaKind,setMediaKind]=useState(audioTracks.length?'audio':'video');
 useEffect(()=>{
  if(playback.origin!==playback.route||!playback.activeId)return;
  if(videoTracks.some(track=>track.id===playback.activeId))setMediaKind('video');
  else if(audioTracks.some(track=>track.id===playback.activeId))setMediaKind('audio');
 },[audioTracks,videoTracks,playback.origin,playback.route,playback.activeId]);
 const tracks=mediaKind==='video'?videoTracks:audioTracks;
 const[selectedId,setSelectedId]=useState(tracks[0]?.id||''),[query,setQuery]=useState(''),[order,setOrder]=useState<string[]>([]);
 const current=playback.origin===playback.route&&tracks.find(t=>t.id===playback.activeId);
 const selected=current||tracks.find(t=>t.id===selectedId)||tracks[0];
 const ordered=useMemo(()=>{const map=new Map(tracks.map(t=>[t.id,t]));return order.length?order.flatMap(id=>map.has(id)?[map.get(id)!]:[]):tracks;},[order,tracks]);
 const queue=useMemo(()=>{const index=ordered.findIndex(t=>t.id===selected?.id);return [...ordered.slice(index+1),...ordered.slice(0,index)];},[ordered,selected?.id]);
 function select(track:MusicTrack, sequence=ordered){
  if(current&&current.id===track.id&&sequence===ordered){playback.toggle();return;}
  setSelectedId(track.id);
  const index=sequence.findIndex(t=>t.id===track.id);
  playback.play({track,queue:[...sequence.slice(index+1),...sequence.slice(0,index)],albumMode:true,onTrackPlay});
 }
 const needle=searchText(query);
 const filtered=tracks.filter(t=>searchText([title(t),t.title,t.album?.title,...t.artists.flatMap(a=>[a.name,a.slug,...a.aliases||[]])].filter(Boolean).join(' '),1600).includes(needle));
 const playableIds=useMemo(()=>new Set([...audioTracks,...videoTracks].map(t=>t.id)),[audioTracks,videoTracks]);
 const unavailable=allTracks.filter(t=>!playableIds.has(t.id));
 const unavailableList=unavailable.length>0&&<details className={styles.empty}><summary>{unavailable.length.toLocaleString('fa-IR')} قطعه فعلاً پخش آنلاین ندارد</summary><ul>{unavailable.map(t=><li key={t.id}><Link href={'/music/'+t.id}>{title(t)}</Link></li>)}</ul></details>;
 if(!selected)return <>{unavailableList||<p className={styles.empty}>هنوز آهنگ قابل‌پخشی ثبت نشده است.</p>}</>;
 function shuffled(){const shuffled=[...tracks];for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}setOrder(shuffled.map(t=>t.id));select(shuffled[0],shuffled);}
 return <section id="artist-tracks" className={styles.workspace} aria-label={'آرشیو '+artistName}>
  <div className={styles.albumHeader}>
   {audioTracks.length>0&&videoTracks.length>0&&<div className={styles.kinds} role="group" aria-label="نوع آثار"><button type="button" aria-pressed={mediaKind==='audio'} onClick={()=>{setOrder([]);setMediaKind('audio');}}>آهنگ‌ها</button><button type="button" aria-pressed={mediaKind==='video'} onClick={()=>{setOrder([]);setMediaKind('video');}}>موزیک‌ویدیوها</button></div>}
   <div className={styles.tools}><button className={styles.collectionPlay} onClick={()=>select(current||ordered[0])} type="button" aria-label={current&&playback.playing?'مکث پخش':'پخش مجموعه'}>{current&&playback.playing?<Pause size={21} fill="currentColor"/>:<Play size={21} fill="currentColor"/>}<span>{current&&playback.playing?'مکث':'پخش مجموعه'}</span></button><button className={styles.secondary} onClick={shuffled} aria-label="پخش درهم" title="پخش درهم" type="button"><Shuffle size={18}/></button><label className={styles.search}><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} aria-label="جستجو در قطعه‌ها" placeholder="نام آهنگ را پیدا کن…"/></label></div>
  </div>
  <section className={styles.library}><header className={styles.header}><div><h2>فهرست قطعه‌ها</h2><p>{tracks.length.toLocaleString('fa-IR')} آهنگ در این صفحه · پخش پیوسته به ترتیب انتخاب</p></div><ListMusic size={22}/></header>
   <ol className={styles.list}>{filtered.map(t=><li className={styles.row} data-active={t.id===selected.id} key={t.id}><button className={styles.track} onClick={()=>select(t)} type="button" aria-current={t.id===selected.id?'true':undefined} aria-label={'پخش '+title(t)}>
    <span className={styles.number}>{(tracks.indexOf(t)+1).toLocaleString('fa-IR')}</span><span className={styles.cover} data-yalda-thumb>{t.coverUrl?<img src={mirroredImageUrl(t.coverUrl)} alt="" loading="lazy" decoding="async"/>:<Disc3 size={20}/>}<YaldaOrnament id={t.id}/></span>
    <span className={styles.copy}><strong>{title(t)}</strong><small>{t.artists.map(a=>a.name).join(' · ')||artistName}</small></span>{current&&t.id===current.id&&playback.playing?<Pause className={styles.play} size={17} fill="currentColor"/>:<Play className={styles.play} size={17} fill={t.id===selected.id?'currentColor':'none'}/>}
   </button><Link href={'/music/'+t.id} className={styles.info} aria-label={'صفحه و دانلود '+title(t)}><Info size={18}/></Link></li>)}</ol>{!filtered.length&&<p className={styles.empty} role="status">قطعه‌ای پیدا نشد؛ نام کوتاه‌تری امتحان کن.</p>}{unavailableList}
  </section>
  <aside className={styles.now}><MusicPlayer track={selected} queue={queue} albumMode onTrackPlay={onTrackPlay}/></aside>
 </section>;
}

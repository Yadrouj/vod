"use client";
import {useState} from 'react';
import {Share2,Copy,Check,ExternalLink} from 'lucide-react';
import {ResponsiveDialog} from './responsive-dialog';
import {contentShareUrl,socialShareLinks,validEpisodeNumber,type ShareKind,type EpisodeSelection} from '@/lib/content-share';
import styles from './content-share.module.css';

export function ContentShare({kind,id,title,season,episode}:{kind:ShareKind;id:string;title:string}&EpisodeSelection){
  const [open,setOpen]=useState(false),[copied,setCopied]=useState(false),[error,setError]=useState('');
  const [selected,setSelected]=useState<EpisodeSelection>({season,episode});
  const url=contentShareUrl(kind,id,selected);
  function show(){
    const media=kind==='video'?[...document.querySelectorAll<HTMLVideoElement>('video[data-series-season]')].find(v=>v.dataset.analyticsId===id):null;
    const s=Number(media?.dataset.seriesSeason),e=Number(media?.dataset.seriesEpisode);
    setSelected(validEpisodeNumber(s)&&validEpisodeNumber(e)?{season:s,episode:e}:{season,episode});
    setOpen(true);setCopied(false);setError('');
  }
  async function copy(){
    try{await navigator.clipboard.writeText(url);setCopied(true);setError('');}
    catch{setError('لینک را از کادر زیر انتخاب و کپی کن.');}
  }
  async function native(){
    try{await navigator.share({url,title:title+' | سرونما',text:'پخش آنلاین و دانلود در سرونما'});}
    catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))setError('می‌توانی لینک را کپی کنی یا یکی از برنامه‌های زیر را انتخاب کنی.');}
  }
  return <>
    <button className={styles.trigger} type="button" aria-label={'اشتراک‌گذاری '+title} title="اشتراک‌گذاری" onClick={show}><Share2 size={19}/></button>
    <ResponsiveDialog open={open} onClose={()=>setOpen(false)} title="با هم به اشتراک بگذاریم" description={title} theme={kind==='music'?'music':'cinema'}>
      <div className={styles.body}>
        <p>لینک به صفحهٔ پخش همین اثر می‌رود؛ دانلود و اطلاعات اثر هم در دسترس است.</p>
        {typeof navigator!=='undefined'&&!!navigator.share&&<button className={styles.native} type="button" onClick={()=>void native()}><Share2 size={18}/> اشتراک در برنامه‌های گوشی</button>}
        <div className={styles.networks}>{socialShareLinks(url,title).map(s=><a key={s.name} href={s.href} target="_blank" rel="noopener noreferrer">{s.name}<ExternalLink size={14}/></a>)}</div>
        <label htmlFor={'share-'+kind+'-'+id}>لینک پخش</label>
        <div className={styles.copy}><input id={'share-'+kind+'-'+id} value={url} readOnly dir="ltr" onFocus={e=>e.currentTarget.select()}/><button type="button" onClick={()=>void copy()} aria-label="کپی لینک">{copied?<Check size={19}/>:<Copy size={19}/>}</button></div>
        <span role="status">{copied?'لینک کپی شد':error}</span>
        <small>برای اینستاگرام از گزینهٔ برنامه‌های گوشی یا کپی لینک استفاده کن. نمایش پیش‌نمایش و پخش خودکار به برنامهٔ مقصد بستگی دارد.</small>
      </div>
    </ResponsiveDialog>
  </>;
}

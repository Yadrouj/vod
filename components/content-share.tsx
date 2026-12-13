"use client";
import {useEffect,useRef,useState} from 'react';
import {Share2,Copy,Check,ExternalLink,FileAudio,Download,LoaderCircle} from 'lucide-react';
import {ResponsiveDialog} from './responsive-dialog';
import {contentShareUrl,socialShareLinks,validEpisodeNumber,type ShareKind,type EpisodeSelection} from '@/lib/content-share';
import styles from './content-share.module.css';
import {prepareAudioShare} from '@/lib/share-audio-file';

export function ContentShare({kind,id,title,season,episode,artist,cover,audioSource,downloadHref}:{kind:ShareKind;id:string;title:string;artist?:string;cover?:string;audioSource?:string;downloadHref?:string}&EpisodeSelection){
  const [open,setOpen]=useState(false),[copied,setCopied]=useState(false),[error,setError]=useState('');
  const [selected,setSelected]=useState<EpisodeSelection>({season,episode});
  const url=contentShareUrl(kind,id,selected,open ? window.location.origin : undefined);
  const caption=[kind==='music'?'🎧 '+title:'🎬 '+title,artist,kind==='music'?'سرونما · پخش آنلاین، دانلود و باهم شنیدن':'سرونما · پخش آنلاین، دانلود و تماشای هم‌زمان'].filter(Boolean).join('\n');
  const [file,setFile]=useState<File|null>(null),[preparing,setPreparing]=useState(false),[fileSupport,setFileSupport]=useState(false);
  const transfer=useRef<AbortController|null>(null);
  useEffect(()=>()=>transfer.current?.abort(),[]);
  function close(){transfer.current?.abort();setFile(null);setPreparing(false);setOpen(false);}
  function show(){
    const media=kind==='video'?[...document.querySelectorAll<HTMLVideoElement>('video[data-series-season]')].find(v=>v.dataset.analyticsId===id):null;
    const s=Number(media?.dataset.seriesSeason),e=Number(media?.dataset.seriesEpisode);
    setSelected(validEpisodeNumber(s)&&validEpisodeNumber(e)?{season:s,episode:e}:{season,episode});
    setOpen(true);setCopied(false);setError('');
    try{setFileSupport(!!navigator.share&&!!navigator.canShare?.({files:[new File([],'music.mp3',{type:'audio/mpeg'})]}));}catch{setFileSupport(false);}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(url);setCopied(true);setError('');}
    catch{setError('لینک را از کادر زیر انتخاب و کپی کن.');}
  }
  async function native(){
    try{await navigator.share({url,title:title+' | سرونما',text:caption});}
    catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))setError('می‌توانی لینک را کپی کنی یا یکی از برنامه‌های زیر را انتخاب کنی.');}
  }
  async function prepare(){
    if(!audioSource||preparing)return;
    transfer.current?.abort();const controller=new AbortController();transfer.current=controller;setPreparing(true);setError('');
    try{const ready=await prepareAudioShare(audioSource,[title,artist].filter(Boolean).join(' - '),controller.signal);if(!controller.signal.aborted)setFile(ready);}
    catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'آماده‌سازی فایل کامل نشد.');}
    finally{if(!controller.signal.aborted)setPreparing(false);}
  }
  async function shareFile(){
    if(!file)return;
    if(!navigator.canShare?.({files:[file]})){setError('اشتراک این فرمت روی دستگاهت پشتیبانی نمی‌شود؛ گزینهٔ دانلود را بزن.');return;}
    try{await navigator.share({files:[file],title:title+' | سرونما',text:caption+'\n'+url});}
    catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))setError('ارسال فایل انجام نشد؛ دوباره امتحان کن یا دانلود را بزن.');}
  }
  return <>
    <button className={styles.trigger} type="button" aria-label={'اشتراک‌گذاری '+title} title="اشتراک‌گذاری" onClick={show}><Share2 size={19}/></button>
    <ResponsiveDialog open={open} onClose={close} title="با هم به اشتراک بگذاریم" description={title} theme={kind==='music'?'music':'cinema'}>
      <div className={styles.body}>
        {kind==='music'&&<div className={styles.preview}>{cover&&<img src={cover} alt="" width="52" height="52"/>}<div><small>SARVNEMA · موسیقی</small><strong dir="auto">{title}</strong>{artist&&<span dir="auto">{artist}</span>}</div></div>}
        <p>لینک به صفحهٔ پخش همین اثر می‌رود؛ دانلود و اطلاعات اثر هم در دسترس است.</p>
        {audioSource&&<div className={styles.fileBox} data-audio-file-share>
          <strong><FileAudio size={18}/> فایل آهنگ را هم بفرست</strong>
          <small>{fileSupport?'فایل را آماده کن، سپس با دکمهٔ ارسال، تلگرام را از برنامه‌های گوشی انتخاب کن؛ بدون بستن صفحهٔ پخش.':'اشتراک مستقیم فایل در این مرورگر فعال نیست. فایل را دانلود و از داخل تلگرام ارسال کن.'}</small>
          {fileSupport&&<button type="button" className={styles.native} disabled={preparing} onClick={()=>void(file?shareFile():prepare())}>{preparing?<LoaderCircle size={18}/>:<FileAudio size={18}/>} {preparing?'در حال آماده‌سازی فایل…':file?'ارسال فایل؛ انتخاب تلگرام':'آماده کردن فایل آهنگ'}</button>}
          {fileSupport&&<small>حداکثر ۲۰ مگابایت؛ ارسال فقط پس از انتخاب خودت انجام می‌شود.</small>}
          {downloadHref&&<a href={downloadHref} target="_blank" rel="noopener noreferrer"><Download size={15}/> دانلود آهنگ</a>}
          {fileSupport&&<a href={socialShareLinks(url,caption)[0].href} target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/> تلگرام: فقط لینک</a>}
        </div>}
        {typeof navigator!=='undefined'&&!!navigator.share&&<button className={styles.native} type="button" onClick={()=>void native()}><Share2 size={18}/> اشتراک در برنامه‌های گوشی</button>}
        <div className={styles.networks}>{socialShareLinks(url,caption).map(s=>audioSource&&fileSupport&&s.name==='تلگرام'?<button key={s.name} type="button" disabled={preparing} onClick={()=>void(file?shareFile():prepare())}><FileAudio size={16}/>{preparing?'آماده‌سازی…':file?'انتخاب تلگرام و ارسال':'تلگرام · فایل و لینک'}</button>:<a key={s.name} href={s.href} target="_blank" rel="noopener noreferrer">{s.name}{audioSource&&s.name==='تلگرام'?' · لینک':''}<ExternalLink size={14}/></a>)}</div>
        <label htmlFor={'share-'+kind+'-'+id}>لینک پخش</label>
        <div className={styles.copy}><input id={'share-'+kind+'-'+id} value={url} readOnly dir="ltr" onFocus={e=>e.currentTarget.select()}/><button type="button" onClick={()=>void copy()} aria-label="کپی لینک">{copied?<Check size={19}/>:<Copy size={19}/>}</button></div>
        <span role="status">{copied?'لینک کپی شد':error}</span>
        <small>برای اینستاگرام از گزینهٔ برنامه‌های گوشی یا کپی لینک استفاده کن. نمایش پیش‌نمایش و پخش خودکار به برنامهٔ مقصد بستگی دارد.</small>
      </div>
    </ResponsiveDialog>
  </>;
}

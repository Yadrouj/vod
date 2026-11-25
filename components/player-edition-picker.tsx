import {Check,ExternalLink} from 'lucide-react';
import {useId} from 'react';
import type {VodLink} from '@/lib/types';
import {editionOptions,sourcePublisher,sourcePublisherPage} from '@/lib/player-editions';
import {releaseKindLabels,sortedQualities} from '@/lib/release-options';
import styles from './player-edition-picker.module.css';
import {videoCodecHint} from '@/lib/video-codec';

export function PlayerEditionPicker({variants,choice,onChoose,fa,failedUrls}: {
  variants:{source:VodLink;index:number}[];choice:number;onChoose:(index:number)=>void;fa:boolean;failedUrls?:ReadonlySet<string>;
}) {
  const {rows,selected,kinds,qualities,sources}=editionOptions(variants,choice),id=useId();
  if(!selected)return null;
  const byUrl=new Map(sources.map(v=>[v.source.url,v]));
  byUrl.set(selected.source.url,selected);
  const options=[...byUrl.values()];
  return <div className={styles.picker} data-player-editions>
    <fieldset><legend>{fa?'۱. صدا و زیرنویس':'1. Audio & subtitles'}</legend>
      <div className={styles.chips} data-edition-types>{kinds.map(kind=><button key={kind} type="button" aria-pressed={selected.kind===kind} onClick={()=>{
        const matches=rows.filter(r=>r.kind===kind),best=sortedQualities(matches.map(r=>r.quality))[0];
        onChoose((matches.find(r=>r.quality===selected.quality&&!failedUrls?.has(r.source.url))??matches.find(r=>r.quality===best&&!failedUrls?.has(r.source.url))??matches[0]).index);
      }}>{releaseKindLabels[kind][fa?0:1]}{selected.kind===kind&&<Check size={14} aria-hidden/>}</button>)}</div>
      <p className={styles.hint}>{selected.kind==='softsub'?(fa?'زیرنویس را از دکمهٔ زیرنویس پلیر روشن یا عوض کن.':'Enable or change subtitles with the player subtitle button.'):selected.kind==='hardsub'?(fa?'زیرنویس روی تصویر است و خاموش نمی‌شود.':'Subtitles are part of the picture and cannot be turned off.'):selected.kind==='dubbed'?(fa?'این نسخه با صدای دوبلهٔ فارسی ارائه شده.':'This version is listed with Persian dubbed audio.'):(fa?'نوع صدا و زیرنویس مطابق اطلاعات ناشر است.':'Audio and subtitle information comes from the publisher.')}</p>
    </fieldset>
    <fieldset><legend>{fa?'۲. کیفیت تصویر':'2. Picture quality'}</legend><div className={styles.chips} data-edition-qualities dir="ltr">
      {qualities.map(q=><button key={q} type="button" aria-pressed={selected.quality===q} onClick={()=>{
        const matches=rows.filter(r=>r.kind===selected.kind&&r.quality===q);onChoose((matches.find(r=>!failedUrls?.has(r.source.url))??matches[0]).index);
      }}>{q||(fa?'اعلام نشده':'Unspecified')}{selected.quality===q&&<Check size={14} aria-hidden/>}</button>)}
    </div></fieldset>
    <fieldset><legend>{fa?'۳. انتخاب منبع پخش':'3. Playback source'}</legend><div className={styles.sources}>
      {options.map(({source,index})=>{const page=sourcePublisherPage(source),failed=failedUrls?.has(source.url);
        const format=source.url.split(/[?#]/)[0].match(/\.(mkv|mp4|m4v|webm|mov)$/i)?.[1]?.toUpperCase();
        const file=source.fileName||source.url.split(/[?#]/)[0];
        const codec=videoCodecHint(source);
        const audio=/6ch|8ch|dts|truehd|eac3|ac3/i.test(file)?(fa?'صدای چندکاناله':'Multichannel audio'):null;
        return <div key={source.url} className={styles.source} data-selected={selected.index===index}>
          <label className={styles.choose}><input type="radio" name={id} value={index} checked={selected.index===index} onChange={()=>onChoose(index)}/>
            <span><strong>{sourcePublisher(source,fa)}</strong><small>{[source.release,format,codec.label,audio,source.size].filter(v=>v&&!/^(files?|unknown)$/i.test(v)).join(' · ')}</small>
              {codec.penalty>0&&<small>{fa?'سازگاری وابسته به دستگاه است؛ اگر فقط صدا می‌شنوی نسخهٔ H.264 را انتخاب کن.':'Device-dependent video support. If you only hear audio, choose an H.264 version.'}</small>}
              {failed&&<em>{fa?'این نسخه در این نوبت پخش نشد؛ می‌توانی دوباره امتحان کنی.':'This version failed this time. You can retry it.'}</em>}</span>
          </label>
          {page?<a className={styles.publisher} href={page.href} target="_blank" rel="noopener noreferrer" aria-label={(fa?'صفحهٔ ناشر: ':'Publisher page: ')+page.host}><span>{fa?'صفحهٔ ناشر':'Publisher page'}</span><bdi>{page.host}</bdi><ExternalLink size={14} aria-hidden/></a>:<small className={styles.noPage}>{fa?'آدرس سایت اصلی ناشر ثبت نشده':'Original publisher page not listed'}</small>}
        </div>;
      })}
    </div></fieldset>
    <p className={styles.hint}>{fa?'انتخابت را انجام بده و «شروع پخش» را بزن. تا آن موقع، پخش فعلی تغییر نمی‌کند.':'Choose a version, then Start playback. Your current stream stays unchanged until you confirm.'}</p>
  </div>;
}

"use client";

import { useState } from 'react';
import { AudioLines, Check, Play } from 'lucide-react';
import type { MusicTrack } from '@/lib/music-types';
import type { Mix } from '@/lib/music-automix';
import { ResponsiveDialog } from './responsive-dialog';
import styles from './music-automix.module.css';

type Props = {
  tracks: MusicTrack[]; mix: Mix | null; onChange: (selection: Mix | null) => void;
};

export function AutoMix({tracks,mix,onChange}:Props) {
  const [open,setOpen] = useState(false);
  if (tracks.length < 2) return null;
  return <>
    <button className={styles.toggle} type="button" aria-pressed={!!mix} aria-haspopup="dialog"
      onClick={() => setOpen(true)}><AudioLines size={17}/>AutoMix
      {mix && <span>{mix.ids.length.toLocaleString('fa-IR')} قطعه</span>}
    </button>
    {open && <Mixer tracks={tracks} mix={mix} close={()=>setOpen(false)}
      onChange={selection=>{onChange(selection); setOpen(false);}}/>}
  </>;
}

function Mixer({tracks,mix,onChange,close}:Props & {close:()=>void}) {
  const [ids,setIds] = useState(()=>mix?.ids ?? tracks.map(t=>t.id));
  const [seconds,setSeconds] = useState(mix?.seconds ?? 6);
  const selected = new Set(ids);
  return <ResponsiveDialog open theme="music" onClose={close} title="میکس خودکار"
    description="آهنگ‌ها به ترتیب انتخاب پخش می‌شوند. پایان هر آهنگ با شروع آهنگ بعدی ترکیب می‌شود."
    footer={<div className={styles.actions}>
      {mix && <button type="button" onClick={()=>onChange(null)}>خاموش کردن</button>}
      <button type="button" data-start-mix disabled={ids.length < 2} onClick={()=>onChange({ids,seconds})}>
        <Play size={16} fill="currentColor"/>{ids.length < 2 ? 'حداقل دو آهنگ انتخاب کنید' : mix?'اعمال تغییرات':'شروع میکس'}
      </button>
    </div>}>
    <div className={styles.panel}>
      <div className={styles.length}><strong>مدت ترکیب</strong>
        {[3,6,10].map(s=><button type="button" key={s} onClick={()=>setSeconds(s)} aria-pressed={s===seconds}>{s.toLocaleString('fa-IR')} ثانیه</button>)}
      </div>
      <div className={styles.count}><span>{ids.length.toLocaleString('fa-IR')} قطعه انتخاب شده</span>
        <button type="button" onClick={()=>setIds(ids.length ? [] : tracks.map(t=>t.id))}>{ids.length?'پاک کردن انتخاب‌ها':'انتخاب همه'}</button>
      </div>
      {tracks.map(t=><button className={styles.track} type="button" key={t.id} aria-pressed={selected.has(t.id)}
        onClick={()=>setIds(selected.has(t.id)?ids.filter(id=>id!==t.id):[...ids,t.id])}>
        <span>{selected.has(t.id) && (ids.indexOf(t.id)+1).toLocaleString('fa-IR')}</span>
        <span><strong dir="auto">{t.persianTitle||t.title}</strong><small dir="auto">{t.artists.map(a=>a.name).join(' · ')}</small></span>
        {selected.has(t.id) && <Check size={16}/>}
      </button>)}
    </div>
  </ResponsiveDialog>;
}

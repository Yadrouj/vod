"use client";

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { AudioLines, Check, Play, SlidersHorizontal } from 'lucide-react';
import type { MusicTrack } from '@/lib/music-types';
import { clamp, flatDeck, mixWindow, validBpm, type BeatGrid, type DeckSettings, type LiveMixer, type LoopRegion, type Mix } from '@/lib/music-automix';
import { ResponsiveDialog } from './responsive-dialog';
import styles from './music-automix.module.css';

type Props = {
  tracks: MusicTrack[]; mix: Mix | null; onChange: (selection: Mix | null) => void;
  activeId: string; position: number; duration: number;
  live: LiveMixer; onLive: (value: LiveMixer) => void;
  loop: LoopRegion | null; onLoop: (value: LoopRegion | null) => void;
  fxEnabled: boolean; enableFx: () => Promise<boolean>;
  detectBeat: (track: MusicTrack, signal: AbortSignal) => Promise<BeatGrid | null>;
  estimates: Record<string,BeatGrid|null>;
};

export function AutoMix(props:Props) {
  const {tracks,mix,onChange}=props;
  const [open,setOpen] = useState(false);
  if (tracks.length < 2) return null;
  return <>
    <button className={styles.toggle} type="button" aria-pressed={!!mix} aria-haspopup="dialog"
      onClick={() => setOpen(true)}><AudioLines size={17}/>AutoMix
      {mix && <span>{mix.ids.length.toLocaleString('fa-IR')} قطعه</span>}
    </button>
    {open && <Mixer {...props} close={()=>setOpen(false)}
      onChange={selection=>{onChange(selection); setOpen(false);}}/>}
  </>;
}

function Mixer({tracks,mix,onChange,close,activeId,position,duration,live,onLive,loop,onLoop,fxEnabled,enableFx,detectBeat,estimates}:Props & {close:()=>void}) {
  const [ids,setIds] = useState(()=>mix?.ids ?? tracks.map(t=>t.id));
  const [fadeLength,setFadeLength] = useState(String(mix?.seconds ?? 6));
  const seconds = Number(fadeLength);
  const [timed,setTimed] = useState(mix?.startAfter != null);
  const [startAfter,setStartAfter] = useState(String(mix?.startAfter ?? 30));
  const [hasFinish,setHasFinish] = useState(mix?.finishAt != null);
  const [finish,setFinish] = useState(String(mix?.finishAt ?? (mix?.startAfter ?? 30) + (mix?.seconds ?? 6)));
  const [cue,setCue] = useState(String(mix?.cueIn ?? 0));
  const [curve,setCurve] = useState<Mix['curve']>(mix?.curve ?? 'equal');
  const [beatmatch,setBeatmatch] = useState(mix?.beatmatch ?? false);
  const [beats,setBeats] = useState(mix?.beats ?? {});
  const [analyses,setAnalyses] = useState<Record<string,string>>({});
  const jobs = useRef(new Map<string,AbortController>());
  const [fxIssue,setFxIssue] = useState(false);
  const [inPoint,setInPoint] = useState(String(loop?.start ?? 0));
  const [outPoint,setOutPoint] = useState(String(loop?.end ?? 8));
  useEffect(()=>{const active=jobs.current;return ()=>{for(const job of active.values())job.abort();active.clear();};},[]);
  const finiteBetween = (input:string,min:number,max:number) => input.trim() !== '' && Number.isFinite(Number(input)) && Number(input) >= min && Number(input) <= max;
  const validStart = !timed || finiteBetween(startAfter,5,3600);
  const validFinish = !hasFinish || finiteBetween(finish,timed ? Number(startAfter)+.5 : .5,3600);
  const validCue = finiteBetween(cue,0,3600);
  const validLength = finiteBetween(fadeLength,1,30);
  const selected = new Set(ids);
  const aId = selected.has(activeId) ? activeId : ids[0];
  const bId = ids[ids.indexOf(aId)+1];
  const est = (id:string) => beats[id] ?? estimates[id] ?? undefined;
  const plan: Mix = {ids,seconds,startAfter:timed?Number(startAfter):null,finishAt:hasFinish?Number(finish):null,cueIn:Number(cue),curve,beatmatch,beats};
  const timeline = validStart && validFinish && validCue && validLength && mixWindow(duration,Infinity,seconds,plan,
    beatmatch ? {outgoing:est(aId),incoming:est(bId)} : undefined);
  const changeDeck = (deck:'a'|'b',part:keyof DeckSettings,value:number) => onLive({...live,[deck]:{...live[deck],[part]:value}});
  async function detect(track:MusicTrack) {
    if (jobs.current.has(track.id)) return;
    const job = new AbortController();
    jobs.current.set(track.id,job);
    setAnalyses(value=>({...value,[track.id]:'در حال بررسی…'}));
    let result:BeatGrid|null = null;
    try { result=await detectBeat(track,AbortSignal.any([job.signal,AbortSignal.timeout(12000)])); }
    catch { /* Some source formats can't decode a partial sample. */ }
    finally { jobs.current.delete(track.id); }
    if (job.signal.aborted) return;
    if (result) setBeats(value=>({...value,[track.id]:result!}));
    setAnalyses(value=>({...value,[track.id]:result?'تخمین زده شد':'قابل تشخیص نبود؛ BPM را وارد کن.'}));
  }
  const loopValid = finiteBetween(inPoint,0,duration) && finiteBetween(outPoint,Number(inPoint)+.5,duration);
  const clock = (n:number)=>{
    const tenths = Math.round(10*n);
    return `${Math.floor(tenths/600)}:${((tenths%600)/10).toFixed(1).padStart(4,'0')}`;
  };
  return <ResponsiveDialog open theme="music" onClose={close} title="میکس خودکار"
    description="دو دک، یک گذار. زمان‌بندی را تنظیم کن یا میکس را با فیدر به‌دست بگیر."
    footer={<div className={styles.actions}>
      {mix && <button type="button" onClick={()=>onChange(null)}>خاموش کردن</button>}
      <button type="button" data-start-mix disabled={ids.length < 2 || !validStart || !validFinish || !validCue || !validLength} onClick={()=>onChange(plan)}>
        <Play size={16} fill="currentColor"/>{ids.length < 2 ? 'حداقل دو آهنگ انتخاب کنید' : mix?'اعمال تغییرات':'شروع میکس'}
      </button>
    </div>}>
    <div className={styles.panel}>
      <section className={styles.timeline} aria-label="خط زمانی میکس" data-mix-timeline>
        <div><strong>خط زمانی میکس</strong>{duration>0 && <span dir="ltr">{clock(position)} / {clock(duration)}</span>}</div>
        <div className={styles.timelineRail} aria-hidden="true" dir="ltr" style={{
          '--mix-start': `${timeline ? 100*timeline.start/duration : 76}%`,
          '--mix-end': `${timeline ? 100*timeline.end/duration : 100}%`,
          '--mix-head': `${duration>0 ? clamp(100*position/duration,0,100) : 0}%`,
        } as CSSProperties}><i/><b/></div>
        <div><span>شروع <bdi>{timeline ? clock(timeline.start) : timed ? clock(Number(startAfter)||0) : 'نزدیک پایان'}</bdi></span>
          <span>پایان <bdi>{timeline ? clock(timeline.end) : hasFinish ? clock(Number(finish)||0) : 'خودکار'}</bdi></span></div>
      </section>
      <div className={styles.length} role="group" aria-label="زمان شروع میکس"><strong>زمان شروع میکس</strong>
        <button type="button" aria-pressed={!timed} onClick={()=>setTimed(false)}>پایان آهنگ</button>
        <button type="button" aria-pressed={timed} onClick={()=>setTimed(true)}>زمان دلخواه</button>
      </div>
      {timed && <div className={styles.timer}>
        <label>شروع میکس در <input type="number" inputMode="decimal" min={5} max={3600} step={.1}
          aria-label="ثانیه تا شروع میکس" aria-invalid={!validStart} value={startAfter} onChange={event=>setStartAfter(event.target.value)}/> ثانیه</label>
        <small>۵ تا ۳۶۰۰ ثانیه؛ برای آهنگ کوتاه‌تر، زمان خودکار تنظیم می‌شود.</small>
      </div>}
      <div className={styles.length} role="group" aria-label="مدت ترکیب"><strong>مدت ترکیب</strong>
        {[3,6,10,16].map(s=><button type="button" key={s} onClick={()=>setFadeLength(String(s))} aria-pressed={s===seconds}>{s.toLocaleString('fa-IR')} ثانیه</button>)}
      </div>
      <details className={styles.tool}>
        <summary>زمان‌بندی پیشرفته و هماهنگی ضرب</summary>
        <div className={styles.timer}>
          <label><input type="checkbox" checked={hasFinish} onChange={e=>setHasFinish(e.target.checked)}/> زمان پایان دستی</label>
          {hasFinish&&<label>ثانیهٔ پایان گذار <input type="number" inputMode="decimal" min={.5} max={3600} step={.1} value={finish} aria-invalid={!validFinish} onChange={e=>setFinish(e.target.value)}/></label>}
          {!validFinish&&<small>پایان باید دست‌کم نیم‌ثانیه بعد از شروع باشد.</small>}
          <label>مدت گذار (ثانیه) <input type="number" inputMode="decimal" min={1} max={30} step={.5} value={fadeLength} aria-invalid={!validLength}
            onChange={e=>setFadeLength(e.target.value)}/></label>
          <label>نقطهٔ ورود قطعهٔ بعد (ثانیه) <input type="number" inputMode="decimal" min={0} max={3600} step={.1} value={cue} aria-invalid={!validCue} onChange={e=>setCue(e.target.value)}/></label>
          <label>منحنی فید <select value={curve} onChange={e=>setCurve(e.target.value as Mix['curve'])}><option value="equal">قدرت ثابت</option><option value="linear">خطی</option><option value="smooth">نرم (S)</option></select></label>
          <label><input type="checkbox" checked={beatmatch} onChange={e=>setBeatmatch(e.target.checked)}/> هماهنگی ضرب (Beatmatch)</label>
          {beatmatch && <><small>برای هر دو قطعه BPM بگذار؛ در اختلاف زیاد یا بدون BPM، گذار عادی می‌ماند. تخمین خودکار برای ضرب ثابت دقیق‌تر است.</small>
            {[['A',aId],['B',bId]].map(([deck,id])=>{
              const track=tracks.find(t=>t.id===id);
              return track&&<fieldset key={deck} className={styles.deck}>
                <legend>{deck} · {track.persianTitle||track.title}</legend>
                <label>BPM <input type="number" aria-label={`BPM ${deck}`} min={55} max={220} step={.1} value={est(id)?.bpm || ''} aria-invalid={Boolean(est(id)?.bpm && !validBpm(est(id)!.bpm))} onChange={e=>setBeats(value=>({...value,[id]:{bpm:Number(e.target.value),offset:est(id)?.offset??0}}))}/></label>
                <label>ضرب اول (ثانیه) <input type="number" aria-label={`Beat offset ${deck}`} min={0} step={.01} value={est(id)?.offset ?? 0} onChange={e=>setBeats(value=>({...value,[id]:{bpm:est(id)?.bpm??0,offset:Math.max(0,Number(e.target.value))}}))}/></label>
                <button className={styles.outline} type="button" disabled={analyses[id]==='در حال بررسی…'} onClick={()=>void detect(track)}>تخمین BPM</button>
                {analyses[id]&&<small role="status">{analyses[id]}</small>}
              </fieldset>;
            })}
          </>}
        </div>
      </details>
      {mix && <details className={styles.tool}>
        <summary><SlidersHorizontal size={16} aria-hidden /> کنترل زندهٔ دو دک</summary>
        <div className={styles.live}>
          <div className={styles.length}><strong>کراس‌فیدر</strong><button type="button" aria-pressed={live.fader===null} onClick={()=>onLive({...live,fader:null})}>خودکار</button>
            <button type="button" aria-pressed={live.fader!==null} onClick={()=>onLive({...live,fader:live.fader??0})}>دستی</button></div>
          <label className={styles.slider}>A ↔ B <input type="range" aria-label="کراس‌فیدر" min={0} max={1} step={.01} value={live.fader??0} disabled={live.fader===null} onChange={e=>onLive({...live,fader:Number(e.target.value)})}/></label>
          <small>فیدر دستی وقتی قطعهٔ بعد در بازهٔ گذار آماده شد عمل می‌کند؛ کشیدن تا B، گذار را کامل می‌کند.</small>
          {!fxEnabled&&<button className={styles.outline} type="button" onClick={async()=>setFxIssue(!await enableFx())}>فعال‌کردن اکولایزر</button>}
          {fxIssue&&!fxEnabled&&<small role="status">اکولایزر برای این منبع یا مرورگر در دسترس نیست؛ پخش عادی ادامه دارد.</small>}
          <div className={styles.decks}>
            {(['a','b'] as const).map((deck,i)=><fieldset className={styles.deck} key={deck}>
              <legend>{i===0?'A · در حال پخش':'B · قطعهٔ بعد'}</legend>
              <label className={styles.slider}>فیدر {deck.toUpperCase()} <input aria-label={`Deck ${deck.toUpperCase()} level`} type="range" min={0} max={1} step={.01} value={live[deck].level} onChange={e=>changeDeck(deck,'level',Number(e.target.value))}/><bdi>{Math.round(live[deck].level*100)}%</bdi></label>
              {fxEnabled&&(['bass','mid','treble'] as const).map((band,index)=><label className={styles.slider} key={band}>{['بم','میانی','زیر'][index]} <input aria-label={`Deck ${deck.toUpperCase()} ${band}`} type="range" min={-18} max={9} step={1} value={live[deck][band]} onChange={e=>changeDeck(deck,band,Number(e.target.value))}/><bdi>{live[deck][band]} dB</bdi></label>)}
              <button className={styles.outline} type="button" onClick={()=>onLive({...live,[deck]:flatDeck})}>حالت خنثی</button>
            </fieldset>)}
          </div>
        </div>
      </details>}
      {mix && <details className={styles.tool}>
        <summary>لوپ دو نقطه‌ای A/B</summary>
        <div className={styles.timer}>
          <label>نقطهٔ A (ثانیه) <input type="number" min={0} max={duration} step={.1} value={loop?.start ?? inPoint} disabled={!!loop} onChange={e=>setInPoint(e.target.value)}/> <button className={styles.outline} type="button" disabled={!!loop} onClick={()=>setInPoint(position.toFixed(1))}>زمان فعلی</button></label>
          <label>نقطهٔ B (ثانیه) <input type="number" min={.5} max={duration} step={.1} value={loop?.end ?? outPoint} disabled={!!loop} onChange={e=>setOutPoint(e.target.value)}/> <button className={styles.outline} type="button" disabled={!!loop} onClick={()=>setOutPoint(position.toFixed(1))}>زمان فعلی</button></label>
          {validBpm(est(activeId)?.bpm ?? 0) && !loop && <div className={styles.length}>{[4,8,16].map(count=><button type="button" key={count} onClick={()=>{setInPoint(position.toFixed(2));setOutPoint(Math.min(duration,position+count*60/(est(activeId)?.bpm ?? 120)).toFixed(2));}}>{count} ضرب</button>)}</div>}
          <button className={styles.outline} type="button" disabled={!loop&&!loopValid} onClick={()=>onLoop(loop?null:{id:activeId,start:Number(inPoint),end:Number(outPoint)})}>{loop?'خروج از لوپ':'فعال‌کردن لوپ'}</button>
          <small>در حالت لوپ، گذار به قطعهٔ بعد تا خروج از لوپ متوقف می‌شود.</small>
        </div>
      </details>}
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

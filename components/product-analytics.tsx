"use client";
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { PRODUCT_CONSENT, PRODUCT_VISITOR, measurementBlocked, startProductMeasurement } from '@/lib/product-analytics-client';
import styles from './product-analytics.module.css';
import type { Locale } from "@/lib/i18n";

const copy = {
  fa: {
    title:"سرونما را با هم بهتر کنیم؟", detail:"با اجازهٔ شما، بازدید و زمان پخش را بدون نام، IP، متن جستجو یا ضبط صفحه اندازه می‌گیریم. هر وقت بخواهید می‌توانید خاموشش کنید.",
    yes:"موافقم", no:"نه، ممنون", consent:"اجازه آمار محصول", settings:"حریم خصوصی", on:"آمار روشن", off:"آمار خاموش",
    disable:"توقف آمار ناشناس محصول", enable:"اجازه به آمار ناشناس محصول",
  },
  hi: {
    title:"क्या आप SarvNema को बेहतर बनाने में मदद करेंगे?", detail:"आपकी अनुमति से हम पेज व्यू और देखने का समय मापेंगे। इसमें आपका नाम, आईपी, खोजे गए शब्द या स्क्रीन रिकॉर्डिंग शामिल नहीं हैं। आप कभी भी इसे बंद कर सकते हैं।",
    yes:"अनुमति दें", no:"नहीं, धन्यवाद", consent:"आँकड़ों की अनुमति", settings:"गोपनीयता", on:"आँकड़े चालू", off:"आँकड़े बंद",
    disable:"अनाम आँकड़े बंद करें", enable:"अनाम आँकड़ों की अनुमति दें",
  },
  en: {
    title:"Help improve SarvNema?", detail:"With your permission we measure visits and playback time without your name, IP address, search text or screen recordings. You can turn this off at any time.",
    yes:"Allow", no:"No thanks", consent:"Analytics permission", settings:"Privacy", on:"Analytics on", off:"Analytics off",
    disable:"Disable anonymous analytics", enable:"Allow anonymous analytics",
  },
};

export function ProductAnalytics({ locale }: { locale:Locale }) {
  const pathname=usePathname();
  const [choice,setChoice]=useState<string|null>(null),[enabled,setEnabled]=useState(false);
  useEffect(()=>{const controller=new AbortController();queueMicrotask(()=>{if(controller.signal.aborted||measurementBlocked())return;try{setChoice(localStorage.getItem(PRODUCT_CONSENT));}catch{return;}void fetch('/api/analytics',{cache:'no-store',signal:controller.signal}).then(r=>r.ok?r.json():null).then(v=>{if(!controller.signal.aborted)setEnabled(v?.enabled===true);}).catch(()=>{});});return()=>controller.abort();},[]);
  useEffect(()=>{if(enabled&&choice==='yes')return startProductMeasurement();},[choice,enabled]);
  useEffect(()=>{const sync=(event:StorageEvent)=>{if(event.key===PRODUCT_CONSENT)setChoice(event.newValue);};window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync);},[]);
  useEffect(()=>{window.dispatchEvent(new Event('sarvnema:analytics-route'));},[pathname]);
  function choose(value:string) {try{localStorage.setItem(PRODUCT_CONSENT,value);if(value!=='yes'){localStorage.removeItem(PRODUCT_VISITOR);sessionStorage.removeItem('sarvnema-product-session-v1');}}catch{}setChoice(value);}
  if(!enabled)return null;
  const text = copy[locale];
  const label = choice === 'yes' ? text.disable : text.enable;
  if(choice)return <button className={styles.preferences} onClick={()=>choose(choice==='yes'?'no':'yes')} aria-label={label} title={label}>{text.settings} · {choice==='yes'?text.on:text.off}</button>;
  return <aside className={styles.consent} aria-label={text.consent} dir={locale==="fa"?"rtl":"ltr"}>
    <div><strong>{text.title}</strong><p>{text.detail}</p></div>
    <button onClick={()=>choose('yes')}>{text.yes}</button>
    <button onClick={()=>choose('no')}>{text.no}</button>
  </aside>;
}

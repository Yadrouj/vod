import type { Locale } from '@/lib/i18n';
import {Search} from 'lucide-react';
import {SearchHistory} from './search-history';
import styles from './discovery-search.module.css';
export function SearchStart({locale,music,onSelect}:{locale: Locale;music:boolean;onSelect:(query:string)=>void}) {
  const fa = locale === "fa";
  return <div className={styles.empty} data-search-start>
    <SearchHistory locale={locale} onSelect={onSelect}/>
    <span className={styles.startIcon} aria-hidden><Search size={25}/></span>
    <strong>{fa?'چی دوست داری پیدا کنیم؟':locale === "hi" ? "आप क्या खोजना चाहते हैं?" : 'What would you like to find?'}</strong>
    <p>{fa?(music?'نام آهنگ یا خواننده را بنویس؛ حتی اگر املایش را دقیق نمی‌دانی.':'نام فارسی، انگلیسی یا کد IMDb را بنویس؛ املای دقیق هم لازم نیست.'): locale === 'hi' ? (music ? 'गाने या कलाकार का नाम लिखें।' : 'फ़िल्म, सीरीज़ या IMDb आईडी लिखें। सही वर्तनी याद होना ज़रूरी नहीं है।') : 'Search a title or an artist. Close spelling works too.'}</p>
    <div className={styles.examples}>{(locale === "hi" ? (music ? ["Arijit Singh", "A. R. Rahman", "Shreya Ghoshal"] : ["Dangal", "3 Idiots", "Panchayat"]) : music?['مهستی','Shadmehr','ABBA']:['ادیسه','House','Breaking Bad']).map(value=><button type="button" key={value} dir="auto" onClick={()=>onSelect(value)}>{value}</button>)}</div>
  </div>;
}

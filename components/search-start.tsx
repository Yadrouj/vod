import {Search} from 'lucide-react';
import {SearchHistory} from './search-history';
import styles from './discovery-search.module.css';
export function SearchStart({fa,music,onSelect}:{fa:boolean;music:boolean;onSelect:(query:string)=>void}) {
  return <div className={styles.empty} data-search-start>
    <SearchHistory fa={fa} onSelect={onSelect}/>
    <span className={styles.startIcon} aria-hidden><Search size={25}/></span>
    <strong>{fa?'چی دوست داری پیدا کنیم؟':'What would you like to find?'}</strong>
    <p>{fa?(music?'نام آهنگ یا خواننده را بنویس؛ حتی اگر املایش را دقیق نمی‌دانی.':'نام فارسی، انگلیسی یا کد IMDb را بنویس؛ املای دقیق هم لازم نیست.'):'Search a title or an artist. Close spelling works too.'}</p>
    <div className={styles.examples}>{(music?['مهستی','Shadmehr','ABBA']:['ادیسه','House','Breaking Bad']).map(value=><button type="button" key={value} dir="auto" onClick={()=>onSelect(value)}>{value}</button>)}</div>
  </div>;
}

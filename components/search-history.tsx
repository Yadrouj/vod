'use client';
import {useSyncExternalStore} from 'react';
import {History, X} from 'lucide-react';
import {addSearchHistory, historyQuery, readSearchHistory, SEARCH_HISTORY_KEY} from '@/lib/search-history';
import styles from './search-history.module.css';
const change = 'sarvnema:search-history-changed';
let fallback = '[]';
let memoryOnly = false;
const snapshot = () => { if(memoryOnly)return fallback;try { return localStorage.getItem(SEARCH_HISTORY_KEY) || '[]'; } catch { return fallback; } };
function subscribe(update: () => void) {
  const storage = (event: StorageEvent) => { if (!event.key || event.key === SEARCH_HISTORY_KEY) update(); };
  window.addEventListener(change, update); window.addEventListener('storage', storage);
  return () => { window.removeEventListener(change, update); window.removeEventListener('storage', storage); };
}
function write(rows: string[]) {
  fallback = JSON.stringify(rows);
  try { if (rows.length) localStorage.setItem(SEARCH_HISTORY_KEY, fallback); else localStorage.removeItem(SEARCH_HISTORY_KEY); } catch { memoryOnly=true; /* Storage-disabled browsing still works in memory. */ }
  window.dispatchEvent(new Event(change));
}
export function rememberSearch(query: string) { write(addSearchHistory(readSearchHistory(snapshot()), query)); }
export function SearchHistory({fa, onSelect}: {fa: boolean; onSelect: (q: string) => void}) {
  const rows = readSearchHistory(useSyncExternalStore(subscribe, snapshot, () => '[]'));
  if (!rows.length) return null;
  return <section className={styles.history} aria-label={fa ? 'جستجوهای اخیر' : 'Recent searches'} data-search-history>
    <header><strong>{fa ? 'جستجوهای اخیر' : 'Recent searches'}</strong><button type="button" onClick={() => write([])}>{fa ? 'پاک کردن همه' : 'Clear history'}</button></header>
    <ul>{rows.map(q => <li key={q.toLocaleLowerCase()}>
      <button type="button" className={styles.repeat} onClick={() => onSelect(q)}><History size={17} aria-hidden/><bdi>{q}</bdi></button>
      <button type="button" className={styles.remove} aria-label={fa ? `حذف ${q} از سابقه` : `Remove ${q} from history`} onClick={() => write(readSearchHistory(snapshot()).filter(row => historyQuery(row).toLocaleLowerCase() !== q.toLocaleLowerCase()))}><X size={17} aria-hidden/></button>
    </li>)}</ul>
    <small>{fa ? 'فقط روی همین دستگاه ذخیره می‌شود.' : 'Saved only on this device.'}</small>
  </section>;
}

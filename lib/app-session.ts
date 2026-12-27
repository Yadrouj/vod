/** Device-local installed-web-app state. Never store signed media/download URLs. */
export const APP_PAGE_KEY = 'sarvnema:app-page:v1';
export const APP_SESSION_TTL = 7 * 86400_000;
export type SavedAppPage = {version: 1; href: string; x: number; y: number; at: number};
const allowedQuery = new Set(['q','type','genre','year','minYear','maxYear','minScore','sort','tab','section','collection','artist','album','category','country','language','page','season','episode','quality','playlist','indian']);
export function appPageHref(raw: string): string | null {
  if (!raw.startsWith('/') || raw.startsWith('//') || /[\\\u0000-\u0020]/.test(raw) || raw.length > 4000) return null;
  try {
    const url = new URL(raw, 'https://app.invalid');
    if (url.origin !== 'https://app.invalid') return null;
    url.pathname = url.pathname.replace(/^\/s\/music\/([\w-]+)$/, '/music/$1').replace(/^\/s\/video\/([\w-]+)$/, '/watch/$1');
    const p = url.pathname;
    if (!/^\/(?:$|(?:browse|films|series|top-imdb|animation|iranian-films|classics|updates|apps)\/?$|music(?:\/(?:[\w-]+|artists\/[\w%.-]+|playlists\/[\w-]+|collections\/[\w-]+))?\/?$|mag(?:\/(?:[\w%.-]+|topics\/[\w%.-]+))?\/?$|person\/[\w-]+\/?$|people(?:\/directors)?\/?$|watch\/[\w-]+\/?$|(?:tt\d+|[a-z0-9]+(?:-[a-z0-9]+)+)\/?$)/.test(p)) return null;
    const query = new URLSearchParams();
    for (const [key,value] of url.searchParams) if (allowedQuery.has(key) && value.length <= 180) query.set(key, value);
    if (p === "/updates" && url.searchParams.get("kind") === "episodes") query.set("kind", "episodes");
    const video = url.searchParams.get("video");
    if ((p === "/classics" || p.startsWith("/watch/old-iranian-")) && video && /^[\w-]{11}$/.test(video)) {
      if (p !== "/classics" && url.searchParams.get("player") === "youtube") query.set("player", "youtube");
      query.set("video", video);
    }
    const hash = /^#[\w-]{1,80}$/.test(url.hash) ? url.hash : '';
    return p + (query.size ? '?' + query : '') + hash;
  } catch { return null; }
}
export function freshAppState(at: unknown, now = Date.now()): at is number {
  return typeof at === 'number' && Number.isFinite(at) && now - at >= -300_000 && now - at <= APP_SESSION_TTL;
}
export function readAppPage(raw: string | null, now = Date.now()): SavedAppPage | null {
  try {
    const row = JSON.parse(raw || 'null');
    if (!row || row.version !== 1 || !freshAppState(row.at, now) || typeof row.href !== 'string') return null;
    const href = appPageHref(row.href); if (!href) return null;
    const coordinate = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(10_000_000, v)) : 0;
    return {version:1, href, at:row.at, x:coordinate(row.x), y:coordinate(row.y)};
  } catch { return null; }
}
export function installedWebApp(device: Pick<Navigator,'userAgent'> & {standalone?: boolean}, matches: boolean) {
  return !/\bSarvNemaAndroid\//.test(device.userAgent) && (device.standalone === true || matches);
}
export function isIOSDevice(device:{userAgent:string;platform?:string;maxTouchPoints?:number}) {
  return /iPad|iPhone|iPod/.test(device.userAgent) || device.platform==='MacIntel'&&(device.maxTouchPoints??0)>1;
}
export function appLaunchTarget({installed, href, referrer, navigation, saved}:{installed:boolean; href:string; referrer:string; navigation:string; saved:SavedAppPage|null}) {
  // A warm resume, Home click, reload, Back, or explicit incoming deep link is
  // never a reason to send a listener elsewhere.
  return installed && href === '/' && !referrer && navigation !== 'reload' && navigation !== 'back_forward' && saved && saved.href !== '/' ? saved : null;
}

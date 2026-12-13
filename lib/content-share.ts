import {sharingOrigin, SITE_ORIGIN} from './app-origin';

export type ShareKind = 'video' | 'music';
export type EpisodeSelection = { season?: number | null; episode?: number | null };
export const SHARE_ORIGIN = SITE_ORIGIN;
export const validShareId = (id:string) => /^[a-zA-Z0-9_-]{1,180}$/.test(id);
export const validEpisodeNumber = (v:unknown):v is number => typeof v==='number' && Number.isSafeInteger(v) && v>0 && v<=999;

/** Stable catalog IDs only; never put expiring media URLs in a share. */
export function contentSharePath(kind:ShareKind,id:string,selection:EpisodeSelection={}) {
  if(!validShareId(id))throw Error('Invalid share ID');
  const q=new URLSearchParams();
  if(kind==='video'&&validEpisodeNumber(selection.season)&&validEpisodeNumber(selection.episode)){
    q.set('season',String(selection.season));q.set('episode',String(selection.episode));
  }
  return '/s/'+kind+'/'+encodeURIComponent(id)+(q.size?'?'+q:'');
}
export function contentShareUrl(kind:ShareKind,id:string,selection:EpisodeSelection={},currentOrigin?:string) {
  return sharingOrigin(currentOrigin)+contentSharePath(kind,id,selection);
}
export function contentShareImage(kind:ShareKind,id:string) {
  if(!validShareId(id))throw Error('Invalid share ID');
  return SHARE_ORIGIN+'/api/share-image/'+kind+'/'+encodeURIComponent(id);
}
export function socialShareLinks(url:string,title:string) {
  const u=new URL(url);
  if(u.origin!==sharingOrigin(u.origin)||u.username||u.password||!u.pathname.startsWith('/s/'))throw Error('Invalid public share URL');
  const text=title+' | سرونما · پخش آنلاین و دانلود';
  return [
    {name:'تلگرام',href:'https://t.me/share/url?'+new URLSearchParams({url,text})},
    {name:'واتساپ',href:'https://wa.me/?'+new URLSearchParams({text:text+'\n'+url})},
    {name:'X',href:'https://twitter.com/intent/tweet?'+new URLSearchParams({url,text})},
    {name:'فیس‌بوک',href:'https://www.facebook.com/sharer/sharer.php?'+new URLSearchParams({u:url})},
    {name:'لینکدین',href:'https://www.linkedin.com/sharing/share-offsite/?'+new URLSearchParams({url})},
  ];
}

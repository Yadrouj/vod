import { releaseKind, sortedQualities, type ReleaseKind } from "./release-options";
import {isDonyayeSerial} from "./playback-help";
import type {VodLink} from "./types";
const publishers:Record<string,[string,string]>={
  f2my:["فیلم‌تو‌مدیا","Film2Media"],familymovie:["فمیلی‌مووی","FamilyMovie"],moviezland:["مووی‌لندز","MovieLandz"],moviesho:["مووی‌شو","MovieSho"],zardfilm:["زردفیلم","ZardFilm"],glorytoon:["گلوری‌تون","Glorytoon"],avamovie:["آوامووی","AvaMovie"]
};
export function sourcePublisher(link:Partial<VodLink>,fa:boolean) {
  const provider=link.sourceProvider?.toLowerCase().trim()||"";
  if(Object.hasOwn(publishers,provider))return publishers[provider][fa?0:1];
  if(isDonyayeSerial(link))return fa?"دنیای سریال":"Donyaye Serial";
  // Only use a publisher's page, never the delivery server or signed file URL.
  try{const page=new URL(link.sourceUrl||""), media=new URL(link.url||"");
    if(/^https?:$/.test(page.protocol)&&page.hostname!==media.hostname&&!/^(?:dl\d*|cdn\d*|download|edge\d*)\./i.test(page.hostname)&&!/[.](?:mkv|mp4|m3u8|zip)$/i.test(page.pathname))return page.hostname.replace(/^www\./,"");
  }catch{}
  return /^[\p{L}\d _-]{2,30}$/u.test(provider)?provider:fa?"ناشر ثبت نشده":"Publisher not listed";
}
export function edition(link:VodLink) {
  const details=[link.label,link.fileName].filter(Boolean).join(" ");
  const byGroup=releaseKind(link.group??"");
  return {kind:byGroup==="other"?releaseKind(details):byGroup, quality:link.quality?.trim()||details.match(/\b(2160|1440|1080|720|576|480|360|240)p\b/i)?.[0]?.toLowerCase()||""};
}
export function editionOptions(variants:{source:VodLink;index:number}[],choice:number){
  const rows=variants.map(v=>({...v,...edition(v.source)}));
  const selected=rows.find(r=>r.index===choice)??rows[0];
  const kinds=(["dubbed","softsub","hardsub","original","other"] as ReleaseKind[]).filter(k=>rows.some(r=>r.kind===k));
  const sameKind=rows.filter(r=>r.kind===selected?.kind);
  const qualities=sortedQualities(sameKind.map(r=>r.quality)); if(sameKind.some(r=>!r.quality))qualities.push("");
  return {rows,selected,kinds,qualities,sources:sameKind.filter(r=>r.quality===selected?.quality)};
}

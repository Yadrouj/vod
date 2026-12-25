import { releaseKind, sortedQualities, type ReleaseKind } from "./release-options";
import {isDonyayeSerial} from "./playback-help";
import type {VodLink} from "./types";
const publishers:Record<string,[string,string]>={
  wizardingcenter:["مرکز دنیای جادوگری","Wizarding Center"],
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
const publisherHomes:Record<string,string>={f2my:'https://www.f2my.top/',moviesho:'https://www.moviesho.com/',moviezland:'https://movielandz.com/',familymovie:'https://familymovie.tr/',glorytoon:'https://glorytoon.com/'};
export function sourcePublisherPage(link:Partial<VodLink>):{href:string;host:string}|null {
  const home=publisherHomes[link.sourceProvider?.toLowerCase()||''];
  const knownHost=home?new URL(home).hostname.replace(/^www\./,''):null;
  for(const value of [link.sourceUrl,home]) {
    try{const page=new URL(value||'');
      const host=page.hostname.toLowerCase(),mediaHost=new URL(link.url||'https://invalid.invalid').hostname;
      if(!/^https?:$/.test(page.protocol)||page.username||page.password||page.port||(host===mediaHost&&host.replace(/^www\./,'')!==knownHost)
        ||host==='localhost'||!host.includes('.')||/^[\d.]+$/.test(host)||host.includes(':')
        ||/^(dl\d*|cdn\w*|edge\d*|traffic|download)\./i.test(host)
        ||/\.(mkv|mp4|m3u8|mp3|srt|vtt|zip)\b/i.test(page.pathname))continue;
      return {href:page.href,host:host.replace(/^www\./,'')};
    }catch{/* Missing publisher provenance is not a download host. */}
  }
  return null;
}
export function playbackEditionLabel(link:VodLink,fa:boolean) {
  const {kind,quality}=edition(link);
  const labels={dubbed:fa?'دوبله فارسی':'Persian dubbed',softsub:fa?'زیرنویس قابل تغییر':'Soft subtitles',hardsub:fa?'زیرنویس چسبیده':'Hard subtitles',original:fa?'زبان اصلی':'Original language',other:fa?'سایر نسخه‌ها':'Other versions'};
  return [quality,labels[kind],sourcePublisher(link,fa)].filter(Boolean).join(' · ');
}
export function editionOptions(variants:{source:VodLink;index:number}[],choice:number){
  const rows=variants.map(v=>({...v,...edition(v.source)}));
  const selected=rows.find(r=>r.index===choice)??rows[0];
  const kinds=(["dubbed","softsub","hardsub","original","other"] as ReleaseKind[]).filter(k=>rows.some(r=>r.kind===k));
  const sameKind=rows.filter(r=>r.kind===selected?.kind);
  const qualities=sortedQualities(sameKind.map(r=>r.quality)); if(sameKind.some(r=>!r.quality))qualities.push("");
  return {rows,selected,kinds,qualities,sources:sameKind.filter(r=>r.quality===selected?.quality)};
}

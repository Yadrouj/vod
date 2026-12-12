import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {cleanText,decodeHtmlEntities} from './music-catalog.mjs';
import {writeJsonAtomic} from './atomic-json.mjs';
export const sourcePage='https://musictag.ir/details/23363/';
const singer={slug:'mostafa-javidan',name:'مصطفی جاویدان',sourceUrl:sourcePage,
  aliases:['درویش مصطفی جاویدان','درویش جاویدان','Mostafa Javidan','Mustafa Javidan','Mostafa Javidaan','Darvish Mostafa Javidan']};
export function parseJavidan(html){
  const tracks=[],seen=new Set();
  for(const m of html.matchAll(/<a\b[^>]*href=["'](https:\/\/dl\.musictag\.ir\/[^"']+\.mp3)["'][^>]*>/gi)){
    const url=decodeHtmlEntities(m[1]);if(seen.has(url))continue;seen.add(url);
    if(!/mostafa.*javidan/i.test(decodeURIComponent(url)))continue;
    const label=[...html.slice(0,m.index).matchAll(/«([^»]{1,220})»/g)].at(-1)?.[1];
    if(!label)continue;
    const title=cleanText(label).replace(/[🔸🔹🎵🎶]/gu,'').replace(/^(?:دانلود\s+)?(?:آهنگ|اهنگ|موسيقي|موسیقی|ترانه)(?:\s+(?:دلنشين|دلنشین|پرطرفدار))?\s*/u,'')
      .replace(/(?:از\s+)?(?:درویش\s+)?مصطفی\s+جاویدان\s*[-–—:]?\s*/gu,'')
      .replace(/^(?:موزيک|موزیک|جذاب|زیبا|جدید)\s+/u,'')
      .replace(/\s*(?:با\s*صدای|با\s*نوای)\s*$/u,'')
      .replace(/^[-–—\s]+|[-–—\s]+$/g,'').trim();
    if(!title||title.length>120)continue;
    const id='javidan-'+createHash('sha256').update(url).digest('hex').slice(0,18);
    tracks.push({id,kind:'track',title,persianTitle:title,artist:singer,artists:[singer],
      coverUrl:'/media/music/artists/mostafa-javidan.jpg',description:'آرشیو آثار مصطفی جاویدان؛ منبع این نسخه: موزیک تگ.',
      sourceUrl:sourcePage,publishedAt:null,category:'موسیقی قدیمی فارسی',moods:[],
      folder:{root:'Music',year:null,month:null,day:null},
      sources:[{url,label:'موزیک تگ · MP3',quality:/128\.mp3$/.test(url)?'128 kbps':null,kind:'stream',provider:'musictag',sourcePageUrl:sourcePage}]});
  }
  return tracks;
}
async function main(){
  const {verifyMusicSources}=await import('./prepare-release-bundle.mjs');
  const dir='.media-cache/mostafa-javidan';
  await mkdir(dir,{recursive:true});
  const html=await readFile(dir+'/musictag.html','utf8').catch(async()=>{
    const r=await fetch(sourcePage,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Publisher page unavailable');return r.text();
  });
  const candidates=parseJavidan(html);
  const previous=JSON.parse(await readFile(dir+'/verification.json','utf8').catch(()=>'{"checks":[]}'));
  const recent=new Map(previous.checks.filter(c=>c.available&&c.verification==='media-prefix-v1'&&Date.now()-Date.parse(c.checkedAt)>=0&&Date.now()-Date.parse(c.checkedAt)<3600000).map(c=>[c.url,c]));
  for(const t of candidates)t.sources=t.sources.map(s=>({...s,...recent.get(s.url)}));
  const checked=await verifyMusicSources(candidates,{workers:2,gapMs:900,timeoutMs:12000});
  await writeJsonAtomic(dir+'/verification.json',{sourcePage,candidates:candidates.map(t=>({title:t.title,url:t.sources[0].url})),checks:checked.checks});
  if(!checked.tracks.length)throw Error('No verified audio. No published catalog replaced.');
  const observedAt=new Date().toISOString(),tracks=checked.tracks.map(t=>({...t,artist:singer,artists:[singer],addedAt:observedAt}));
  const cover='https://musictag.ir/wp-content/uploads/2024/01/Darvish-Mostafa-Javidan.jpg';
  const bytes=await readFile('public/media/music/artists/mostafa-javidan.jpg').catch(async()=>{
    const image=await fetch(cover,{signal:AbortSignal.timeout(15000)});if(!image.ok)throw Error('Singer cover unavailable');
    return Buffer.from(await image.arrayBuffer());
  });
  if(bytes.length>2*1024*1024||bytes[0]!==255||bytes[1]!==216)throw Error('Invalid singer cover');
  await mkdir('public/media/music/artists',{recursive:true});await writeFile('public/media/music/artists/mostafa-javidan.jpg',bytes);
  await writeJsonAtomic('lib/data/mostafa-javidan.json',{observedAt,tracks,newTrackIds:tracks.map(t=>t.id),
    artists:[{...singer,coverUrl:tracks[0].coverUrl,profileImageUrl:tracks[0].coverUrl,profileSourceUrl:sourcePage,
      bio:'مصطفی جاویدان، شناخته‌شده با نام درویش جاویدان؛ این صفحه آثار قابل‌پخشِ تأییدشده و لینک ناشر هر نسخه را گردآوری می‌کند.',
      trackIds:tracks.map(t=>t.id),categories:['موسیقی قدیمی فارسی']}]});
  console.log(JSON.stringify({candidates:candidates.length,verified:tracks.length,titles:tracks.map(t=>t.title)},null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e);process.exitCode=1;});

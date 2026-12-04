import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { editionDate, editions, references } from './listening-room-selections.mjs';
import { writeJsonAtomic } from './atomic-json.mjs';

const norm = text => (text || '').normalize('NFKC').toLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\s\p{P}\p{S}\u200c]+/gu,' ').trim();
const hash = s => createHash('sha256').update(s).digest().readUInt32BE(0);
// Artist + recording anchors from the credited published track lists. These
// are tie-breakers within the chosen lineup, never title-only substitutions.
const anchors = new Map(Object.entries({
  'ابی':'قصه عشق|کلبه', 'گوگوش':'مخلوق', 'داریوش':'دنیای این روزای من',
  'سیاوش-قمیشی':'الکی', 'معین':'طناز', 'اندی':'تولد', 'هایده':'ساقی',
  'mohsen-yeganeh':'بهت قول میدم', 'sirvan-khosravi':'زیر آب',
  'aron-afshar':'شب رویایی',
}).map(([artist,names])=>[artist,new Set(names.split('|').map(norm))]));
const artists = new Set(editions.flatMap(e => e.artists));
const pool = new Map();
const catalog = JSON.parse(await fs.readFile('public/data/music-index.json','utf8'));
for (const track of catalog.tracks) {
  const artist = track.artist?.slug;
  if (!artists.has(artist) || track.kind !== 'track') continue;
  const audio = track.sources.filter(s => s.available !== false && s.playback !== false && /^https?:\/\//i.test(s.url) && /\.(mp3|m4a|aac|ogg|opus|flac)(?:$|[?#])/i.test(s.url));
  if (!audio.length) continue;
  const name = norm(track.artist.name);
  const display = norm(track.persianTitle);
  // Reject publisher pages misattributed via an unrelated artist tag. Prefer
  // the Persian recording name so re-uploads under English IDs deduplicate.
  if (display && /[آ-ی]/.test(display) && !display.includes(name) && display !== norm(track.title)) continue;
  const title = (display || norm(track.title)).replace(name,'').replace(/(?:ریمیکس|remix|نسخه جدید|بازپخش|اجرای زنده|ورژن جدید|آهنگ|دانلود)/g,'').trim();
  if (!title || /پلی لیست|گلچین|مجموعه آهنگ|میکس طولانی/.test(title)) continue;
  const key = artist + ':' + title;
  const row = {track:{...track,sources:audio}, key, score: 4 * Number(anchors.get(artist)?.has(title)===true) + Number(!!track.coverUrl) + 2 * Number(audio.some(s => s.available === true))};
  const prev = pool.get(key);
  if (!prev || prev.score < row.score || (prev.score === row.score && track.id < prev.track.id)) pool.set(key,row);
}
const byArtist = Map.groupBy([...pool.values()], r => r.track.artist.slug);
const used = new Map(), picked = new Map();
const openers = await fs.readFile('lib/data/listening-room-openers.json','utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return {};throw e});
const playlists = editions.map(e => {
  // Round-robin the specified voices; prefer recordings not used in another
  // edition before deterministic tie-breaking. No unrelated fallback artists.
  const queues = e.artists.map(a => (byArtist.get(a) || []).map(r=>({...r,order:hash(e.id + ':' + r.key)})).sort((a,b)=>(used.get(a.key)||0)-(used.get(b.key)||0)||b.score-a.score||a.order-b.order));
  const selected = [], seenUrls = new Set();
  while(selected.length < 50 && queues.some(q=>q.length)) {
    for (const q of queues) {
      if(selected.length===50) break;
      const r=q.shift(); if(!r || r.track.sources.some(s=>seenUrls.has(s.url))) continue;
      selected.push(r.track); picked.set(r.track.id,r.track); used.set(r.key,(used.get(r.key)||0)+1); r.track.sources.forEach(s=>seenUrls.add(s.url));
    }
  }
  if(selected.length < 50 || !e.artists.every(a=>selected.some(t=>t.artist.slug===a))) throw Error('Insufficient artist coverage: '+e.id+' '+selected.length+' '+e.artists.map(a=>a+':'+(byArtist.get(a)?.length||0)).join(' '));
  const first=selected.findIndex(t=>t.id===openers[e.id]);
  if(first>0)selected.unshift(...selected.splice(first,1));
  const [name,url] = references[e.ref];
  return {id:e.id,title:e.title,scope:'persian',mood:e.mood,description:e.description,selection:'listening-room',inspiration:{name,url},
    trackIds:selected.map(t=>t.id),artistCount:new Set(selected.map(t=>t.artist.slug)).size,
    covers:[...new Set(selected.map(t=>t.coverUrl).filter(Boolean))].slice(0,4),artists:selected.filter((t,i)=>selected.findIndex(v=>v.artist.slug===t.artist.slug)===i).map(t=>t.artist.name),
    updatedAt:editionDate+'T00:00:00Z'};
});
await writeJsonAtomic('lib/data/listening-room.json',{version:1,playlists});
await fs.writeFile('lib/data/listening-room-tracks.json.gz',gzipSync(JSON.stringify([...picked.values()]),{level:9}));
console.log(JSON.stringify({playlists:playlists.length, placements:playlists.reduce((n,p)=>n+p.trackIds.length,0),distinctRecordings:picked.size}));

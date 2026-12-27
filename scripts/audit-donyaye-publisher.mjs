import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { streamVodArchiveItems } from './vod-json-stream.mjs';
import { writeJsonAtomic } from './atomic-json.mjs';
import { contentRestriction } from '../lib/content-restrictions.mjs';
import { publishedDonyayeUrl } from '../lib/donyaye-publisher.mjs';
import { DONYAYE_CURRENT_HOST_RE, donyayeLinkKey } from '../lib/donyaye-link-updates.mjs';
import { probeDonyayeMedia } from './donyaye-link-health.mjs';

// Inspect the complete mounted catalog locally. Rotate a bounded sample of
// real media checks across successive runs without downloading whole videos.
const dir = process.env.VOD_DATA_DIR || 'public/data';
const read = async file => JSON.parse(await readFile(file,'utf8'));
const publisher = await read('data/donyaye-publisher.json');
const output = process.argv[2] || '.media-cache/vod-sync/donyaye-audit.json';
const previous = await read(output).catch(() => null);
const limit = Math.min(1500, Math.max(0, Number(process.env.DONYAYE_AUDIT_PROBES ?? 128)));
const start = previous?.next ?? 0;
const unique = new Set();
const byHost = new Map();
let titles=0, matchedTitles=0, updated=0, alreadyCurrent=0, unmatched=0;
const list = [];
await streamVodArchiveItems(path.join(dir,'vod-catalog.json'), item => {
  let any=false, matched=false;
  const id=item.imdbCode || item.id;
  for (const {url} of [...(item.links || []), ...(item.f2myExtraLinks || [])]) {
    if (!url?.includes('/DonyayeSerial/') || !donyayeLinkKey(url)) continue;
    any=true;
    const target=publishedDonyayeUrl(url,publisher,id);
    if (unique.has(url)) continue;
    unique.add(url);
    const host=new URL(target).hostname;
    byHost.set(host,(byHost.get(host)||0)+1);
    if (!DONYAYE_CURRENT_HOST_RE.test(host)) { unmatched++;continue; }
    if (target !== url) updated++;
    else alreadyCurrent++;
    matched=true;
    if (!contentRestriction(item)) list.push({id,url:target});
  }
  if (any) titles++;
  if (matched) matchedTitles++;
});
const report = { checkedAt:new Date().toISOString(), titles, matchedTitles, distinct:unique.size, updated,
  alreadyCurrent, unmatched, byHost:Object.fromEntries(byHost), sampleSize:list.length, next:start,
  checked:0, passed:0, inconclusive:0, failures:[] };
const deadline=Math.min(Number(process.env.MAINTENANCE_DEADLINE)||Infinity,Date.now()+90000);
const check = async ({id,url}) => {
  const opts={timeoutMs:5500,requireRange:true};
  let result=await probeDonyayeMedia(url,opts);
  report.checked++;
  if (result.state==='missing') result=await probeDonyayeMedia(url,opts);
  if (result.state==='missing') { report.failures.push({itemId:id,url});return; }
  if (result.state!=='verified') { report.inconclusive++;return; }
  const size=Number(result.contentRange?.split('/')[1]);
  if (!Number.isSafeInteger(size) || size<1024*1024) { report.inconclusive++;return; }
  try {
    for (const offset of [Math.floor(size/2),size-16]) {
      const range=offset+'-'+(offset+15);
      const res=await fetch(result.finalUrl, {redirect:'manual',signal:AbortSignal.timeout(5500),
        headers:{Range:'bytes='+range,'user-agent':'SarvNema-Link-Refresh/1.0'}});
      if (res.status!==206 || res.headers.get('content-range')!=='bytes '+range+'/'+size ||
          res.headers.get('content-length')!=='16') {
        await res.body?.cancel();
        report.inconclusive++;return;
      }
      if ((await res.arrayBuffer()).byteLength!==16) { report.inconclusive++;return; }
    }
    report.passed++;
  } catch { report.inconclusive++; }
};
for(let i=0; i<Math.min(limit,list.length) && Date.now()<deadline; i+=2) {
  const group=Array.from({length:Math.min(2,limit-i,list.length-i)},(_,j)=>list[(start+i+j)%list.length]);
  await Promise.all(group.map(check));
  report.next=(start+report.checked)%list.length;
  await pause(275);
}
await writeJsonAtomic(output,report);
await writeJsonAtomic(output+'.failures.json',report.failures);
console.log(JSON.stringify({...report,failures:report.failures.length}));

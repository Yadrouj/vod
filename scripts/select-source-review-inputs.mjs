import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeJsonAtomic} from './atomic-json.mjs';
import {isIndividualMusicRelease} from './prepare-release-bundle.mjs';
export function selectRecentMusic(tracks,limit=30){
  return [...new Map(tracks.filter(isIndividualMusicRelease).map(t=>[t.id,t])).values()]
    .sort((a,b)=>(Date.parse(b.publishedAt)||0)-(Date.parse(a.publishedAt)||0)).slice(0,limit);
}
async function main(){
  const date=process.argv.find(a=>a.startsWith('--date='))?.slice(7);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))throw Error('Use --date=YYYY-MM-DD');
  const root='.media-cache/refresh-'+date,read=async f=>JSON.parse(await readFile(path.join(root,f),'utf8'));
  const report=await read('source-review.json'),inputs=await read('inputs.json');
  const video=[],music=[],review=[];
  for(const name of inputs.video){
    try {
      const raw=await read(name);
      const task=report.sources.find(s=>s.id==='f2my'&&name==='f2my-source.json');
      // The legacy source must have been produced by THIS invocation, not copied
      // from a prior complete run after a timeout.
      if(task&&(await stat('.media-cache/vod-sync/f2my-source.json')).mtimeMs<Date.parse(task.startedAt)) {
        review.push({file:name,state:'retained-previous-snapshot-not-published'});continue;
      }
      if(!Array.isArray(raw.items)||!raw.items.length)continue;
      video.push(name);review.push({file:name,profiles:raw.items.length});
    }catch{/* Missing output is never an instruction to delete existing titles. */}
  }
  for(const name of inputs.music){
    try {
      const raw=await read(name),rows=Array.isArray(raw)?raw:raw.tracks||[];
      const tracks=selectRecentMusic(rows);
      if(!tracks.length)continue;
      const file='selected-'+path.basename(name);await writeJsonAtomic(path.join(root,file),{tracks});
      music.push(file);review.push({file:name,discovered:rows.length,selected:tracks.length});
    }catch{/* Provider failure is kept in the original review report. */}
  }
  await writeJsonAtomic(path.join(root,'inputs-selected.json'),{video,music});
  await writeJsonAtomic(path.join(root,'selection.json'),{scope:'Latest individual releases selected for media verification; complete source results retained in logs',review});
  console.log(JSON.stringify({video,music,review},null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e);process.exitCode=1;});

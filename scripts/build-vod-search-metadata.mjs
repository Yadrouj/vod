// Compact runtime metadata: never load the 100MB people catalog per keystroke.
import {readFile,mkdir,writeFile,rename,unlink} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const clean = value => String(value||'').normalize('NFKD').replace(/\p{M}/gu,'').replace(/ي|ى/g,'ی').replace(/ك/g,'ک').replace(/[^\p{L}\p{N}]+/gu,' ').trim().toLowerCase();
const unique = values => [...new Set(values.filter(v=>typeof v==='string'&&v.trim()).map(v=>v.trim()))];
async function json(file,fallback){try{return JSON.parse(await readFile(file,'utf8'));}catch{return fallback;}}
async function atomic(file,data){await mkdir(path.dirname(file),{recursive:true});const tmp=file+`.${process.pid}.tmp`;try{await writeFile(tmp,JSON.stringify(data)+'\n',{flag:'wx'});await rename(tmp,file);}finally{await unlink(tmp).catch(()=>{});}}

export async function buildSearchMetadata({root=process.cwd(),refreshLabels=false}={}){
 const dir=process.env.VOD_DATA_DIR||path.join(root,'public/data');
 const people=(await json(path.join(dir,'vod-people.json'),{people:{}})).people;
 const cards=(await json(path.join(dir,'vod-index.json'),{items:[]})).items;
 const additions=(await json(path.join(root,'lib/data/legacy-search-additions.json'),{items:[]})).items;
 const labelFile=path.join(root,'lib/data/legacy-search-people.json');
 const labels=await json(labelFile,{version:1,entities:{}});
 const identityLabels=await json(path.join(root,'lib/data/person-name-labels.json'),{});
 const byFa=new Map(Object.values(identityLabels).map(i=>[clean(i.nameFa),i.name]));
 const legacyIds=new Set(cards.filter(i=>i.id.startsWith('old-iranian-')).map(i=>i.imdbCode));
 const relevant=Object.values(people).filter(p=>p.items.some(i=>legacyIds.has(i.imdbCode)));
 if(refreshLabels){
  const ids=relevant.map(p=>p.id.match(/^wd-(Q\d+)$/)?.[1]).filter(id=>id&&!labels.entities[id]);
  for(let offset=0;offset<ids.length;offset+=50){
   const batch=ids.slice(offset,offset+50);
   const url=new URL('https://www.wikidata.org/w/api.php');
   url.search=new URLSearchParams({action:'wbgetentities',ids:batch.join('|'),props:'labels|aliases',languages:'fa|en',format:'json'});
   const response=await fetch(url,{headers:{'User-Agent':'SarvNema/1.0 (bilingual catalog search metadata)'},signal:AbortSignal.timeout(20000)});
   if(response.status===429){console.warn('Wikidata rate limit: retained checked labels; remaining names use existing catalog metadata.');break;}
   if(!response.ok)throw new Error(`Wikidata labels HTTP ${response.status}; completed batches retained`);
   const payload=await response.json();if(payload.error)throw new Error('Wikidata label request rejected');
   for(const[id,entity]of Object.entries(payload.entities||{})){
    const names=unique(['fa','en'].flatMap(lang=>[entity.labels?.[lang]?.value,...(entity.aliases?.[lang]||[]).map(a=>a.value)]));
    if(batch.includes(id)&&names.length)labels.entities[id]={names,source:`https://www.wikidata.org/wiki/${id}`};
   }
   await atomic(labelFile,labels);
   await new Promise(resolve=>setTimeout(resolve,1200));
  }
 }
 const titles={};
 const entry=id=>titles[id]??=( {aliases:[],people:[]} );
 for(const p of Object.values(people)){
  if(!p.categories.some(c=>/actor|actress|cast|star|director|بازیگر|کارگردان/i.test(c)))continue;
  const q=p.id.match(/^wd-(Q\d+)$/)?.[1],label=identityLabels[p.id];
  const names=unique([p.name,label?.name,label?.nameFa,byFa.get(clean(p.name)),...(q?labels.entities[q]?.names||[]:[])]);
  // Common Latin romanizations vary; distance correction also covers typos.
  const variants=names.flatMap(n=>/[a-z]/i.test(n)?[n.replace(/ou/g,'u'),n.replace(/ss/g,'s'),n.replace(/ou/g,'oo')]:[]);
  for(const card of p.items){const value=entry(card.imdbCode);value.people.push(...names,...variants);}
 }
 for(const card of [...cards.filter(c=>legacyIds.has(c.imdbCode)),...additions]){
  const record=await json(path.join(dir,'titles',card.imdbCode+'.json'),card);
  entry(card.imdbCode).aliases.push(...unique([card.title,card.persianTitle,record.originalTitle,record.persianTitle,...(record.searchAliases||[])]));
  entry(card.imdbCode).people.push(...(record.searchPeople||[]));
  for(const credit of record.credits||[]){
   if(!/actor|actress|cast|star|director|بازیگر|کارگردان/i.test(credit.category||''))continue;
   const label=identityLabels[credit.name_id];
   entry(card.imdbCode).people.push(...unique([credit.name_text,label?.name,label?.nameFa,byFa.get(clean(credit.name_text))]));
  }
 }
 for(const entry of Object.values(titles)){entry.aliases=unique(entry.aliases);entry.people=unique(entry.people).slice(0,120);}
 const destination=path.join(root,'lib/data/vod-search-metadata.json');
 await atomic(destination,{version:1,titles});
 await atomic(path.join(dir,'vod-search-metadata.json'),{version:1,titles});
 return {titles:Object.keys(titles).length,legacyTitles:legacyIds.size,legacyPeople:relevant.length,bilingualEntities:Object.keys(labels.entities).length};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)console.log(JSON.stringify(await buildSearchMetadata({refreshLabels:process.argv.includes('--refresh-labels')})));

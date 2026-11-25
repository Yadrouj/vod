// Deliberately manual: reviewed search-index excerpts are not a live chart API.
// The daily direct refresh remains authoritative and replaces this snapshot.
import {readFile,mkdir,writeFile,rename,unlink,stat} from 'node:fs/promises';
import path from 'node:path';
import {refreshImdbTrending} from './refresh-imdb-trending.mjs';
import {refreshHeroArt,validateHeroImage} from './lib/imdb-hero-art.mjs';

const root=process.cwd(),dataDir=path.resolve(process.env.VOD_DATA_DIR||'public/data');
const reviewed=JSON.parse(await readFile(path.join(root,'data/imdb-movie-chart-reviewed.json'),'utf8'));
const sources=JSON.parse(await readFile(path.join(root,'data/imdb-movie-hero-studio-art.json'),'utf8')).items;
const age=Date.now()-Date.parse(reviewed.observedAt);
if(reviewed.capture!=='search-cache'||!Number.isFinite(age)||age<0||age>=7*86400_000)throw new Error('Reviewed chart is not recent enough; review fresh source evidence first.');
const catalog=JSON.parse(await readFile(path.join(dataDir,'vod-index.json'),'utf8'));
const entries=reviewed.entries.map(entry=>{
 if(!entry.catalogId)return {...entry,kind:'movie'};
 const exact=catalog.items.find(i=>i.imdbCode===entry.catalogId&&i.type==='movie'&&i.title===entry.title&&i.year===entry.year);
 if(!exact)throw new Error('Explicit catalog match no longer agrees with reviewed title/year/type.');
 return {...entry,imdbCode:entry.catalogId,kind:'movie'};
});
const imageHosts=new Set(['dx35vtwkllhj9.cloudfront.net','www.endofoakstreet.com','www.sonypictures.co.uk']);
async function studioArt(card){
 const source=sources.find(i=>i.id===card.imdbCode);
 if(!source)return [];
 if(!/^[\w-]+$/.test(source.id))throw new Error('Invalid artwork ID');
 const url=new URL(source.imageUrl);
 if(url.protocol!=='https:'||url.port||url.username||url.password||!imageHosts.has(url.hostname))throw new Error('Unreviewed studio image host');
 const relative=`/media/hero/${source.id}-studio-20261125.jpg`;
 const file=path.join(root,'public',relative);
 try{await stat(file);}catch{
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
  if(response.status!==200||!/^image\/(jpeg|png|webp)/i.test(response.headers.get('content-type')||''))throw new Error('Studio artwork is not an image response');
  const chunks=[];let size=0;
  for await(const chunk of response.body){size+=chunk.length;if(size>12_000_000)throw new Error('Studio image exceeds byte budget');chunks.push(chunk);}
  await mkdir(path.dirname(file),{recursive:true});
  const temporary=file+`.${process.pid}.tmp`;
  try{await writeFile(temporary,Buffer.concat(chunks),{flag:'wx'});await rename(temporary,file);}finally{await unlink(temporary).catch(()=>{});}
 }
 await validateHeroImage(relative,{root});
 return [{url:relative,sourceUrl:source.sourceUrl,provider:'catalog'}];
}
const result=await refreshImdbTrending({root,dataDir,force:true,fetchChart:async kind=>{
 if(kind!=='movie')throw new Error('Movie-only reviewed refresh; TV chart unchanged');
 return {...reviewed,entries};
},refreshArt:async(charts,previous,options)=>refreshHeroArt({movie:{...charts.movie,items:(charts.movie?.items||[]).filter(i=>sources.some(s=>s.id===i.card.imdbCode))}},previous,{
 ...options,root,gallery:studioArt,lookup:async()=>[],credentials:{token:'',apiKey:''},maxTitles:4,
})});
console.log(JSON.stringify(result,null,2));

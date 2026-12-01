import {stat,readFile} from 'node:fs/promises';
import path from 'node:path';
import bundled from './data/vod-search-metadata.json';
export type SearchMetadata = Record<string,{aliases:string[];people:string[]}>;
const fallback=bundled.titles as SearchMetadata;
let current:SearchMetadata=fallback;
let checkedAt=0,modifiedAt=0,lastFile='';
export function currentSearchMetadata(){return current;}
export async function loadSearchMetadata(){
 const file=path.resolve(process.env.VOD_DATA_DIR||'public/data','vod-search-metadata.json');
 if(file===lastFile&&Date.now()-checkedAt<30000)return current;
 checkedAt=Date.now();
 try{
  const info=await stat(file);
  if(file!==lastFile||info.mtimeMs!==modifiedAt){
   const data=JSON.parse(await readFile(file,'utf8'));
   if(data.version!==1||!data.titles||typeof data.titles!=='object'||Array.isArray(data.titles))throw new Error('Invalid search metadata');
   current=data.titles;modifiedAt=info.mtimeMs;
  }
 }catch{if(file!==lastFile)current=fallback;}
 lastFile=file;return current;
}

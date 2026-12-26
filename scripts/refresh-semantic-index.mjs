import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { access, readFile, writeFile, rename, readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { createSemanticModel, DIMENSION, MODEL_REVISION, MAX_TOKENS } from "./semantic-model.mjs";

const root=path.resolve(process.env.VOD_SEMANTIC_DIR||"data/discovery");
const manifestPath=path.join(root,"semantic-manifest.json");
const namePattern=/^semantic-vectors-[a-f0-9]{16}\.i8$/;
const hash=(text)=>createHash("sha256").update(text).digest("hex");
const DELTA_LIMIT=160;
async function main(){
  try {await access(manifestPath);}
  catch {console.log("Semantic index is not installed");return;}
  const prior=JSON.parse(await readFile(manifestPath,"utf8"));
  if(prior.revision!==MODEL_REVISION||prior.dimension!==DIMENSION||prior.maxTokens!==MAX_TOKENS||!namePattern.test(prior.file))throw Error("Semantic index needs a new initial build");
  const old=await readFile(path.join(root,prior.file));
  if(old.length!==prior.rows.length*DIMENSION)throw Error("Invalid semantic vector file");
  execFileSync(process.execPath,["--import","tsx","scripts/export-discovery-documents.ts"],{stdio:"inherit"});
  const docs=JSON.parse(await readFile(path.join(root,"semantic-documents.json"),"utf8"));
  const positions=new Map(prior.rows.map((row,index)=>[row[0],{index,hash:row[1]}]));
  const next=docs.map(doc=>({...doc,hash:hash(doc.text).slice(0,20),prior:positions.get(doc.id)}));
  const changed=next.filter(doc=>doc.hash!==doc.prior?.hash).sort((a,b)=>Number(!!a.prior)-Number(!!b.prior));
  const updates=new Map();
  if(changed.length){
    const model=await createSemanticModel(root);
    try {
      for(const doc of changed.slice(0,DELTA_LIMIT)){
        if(Date.now()>Number(process.env.MAINTENANCE_DEADLINE||Infinity)-10000)break;
        const values=await model.embed(doc.text);
        updates.set(doc.id,Buffer.from(Int8Array.from(values,value=>Math.max(-127,Math.min(127,Math.round(value*127)))).buffer));
      }
    } finally {await model.close();}
  }
  const rows=[], vectors=[];
  for(const doc of next){
    const update=updates.get(doc.id);
    if(update){rows.push([doc.id,doc.hash]);vectors.push(update);}
    else if(doc.prior){rows.push([doc.id,doc.prior.hash]);vectors.push(old.subarray(doc.prior.index*DIMENSION,(doc.prior.index+1)*DIMENSION));}
  }
  if(JSON.stringify(rows)===JSON.stringify(prior.rows)){console.log("Semantic index unchanged");return;}
  const file="semantic-vectors-"+hash(JSON.stringify(rows)).slice(0,16)+".i8";
  await writeFile(path.join(root,file+".tmp"),Buffer.concat(vectors));
  await rename(path.join(root,file+".tmp"),path.join(root,file));
  await writeFile(manifestPath+".tmp",JSON.stringify({...prior,file,rows}));
  await rename(manifestPath+".tmp",manifestPath);
  // Keep the current generation, its immediate predecessor and one backup.
  const generations=await Promise.all((await readdir(root)).filter(name=>namePattern.test(name)).map(async name=>({name,mtime:(await stat(path.join(root,name))).mtimeMs})));
  const keep=new Set([file,prior.file,...generations.sort((a,b)=>b.mtime-a.mtime).slice(0,3).map(item=>item.name)]);
  for(const entry of generations)if(!keep.has(entry.name))await unlink(path.join(root,entry.name));
  console.log(`Semantic index: ${rows.length} titles, ${updates.size} refreshed, ${changed.length-updates.size} pending`);
}
await main();

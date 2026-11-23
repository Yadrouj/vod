import {Worker} from "node:worker_threads";
import path from "node:path";
import type {musicSuggestionReader} from "./music-suggest";
type Result=ReturnType<ReturnType<typeof musicSuggestionReader>>;
let worker:Worker|undefined, sequence=0;
const pending=new Map<number,{resolve:(r:Result)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>}>();
function start(){
  if(worker)return worker;
  const instance=new Worker(path.resolve("scripts/music-suggest-worker.cjs"));
  const stop=()=>{
    if(worker!==instance)return;
    worker=undefined;
    for(const job of pending.values()){clearTimeout(job.timer);job.reject(new Error("Music suggestions unavailable"));}
    pending.clear();
  };
  instance.on("error",stop);instance.on("exit",stop);
  instance.on("message",({id,data,error})=>{
    const job=pending.get(id);if(!job)return;
    clearTimeout(job.timer);pending.delete(id);
    if(error)job.reject(new Error("Music suggestions unavailable"));else job.resolve(data);
  });
  worker=instance;instance.unref();return instance;
}
export function suggestMusicAsync(q:string,limit:number,artists:boolean){
  if(pending.size>=24)return Promise.reject(new Error("Music search busy"));
  const w=start(),id=++sequence;
  return new Promise<Result>((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error("Music search timeout"));},10000);
    pending.set(id,{resolve,reject,timer});
    w.postMessage({id,q,limit,artists});
  });
}

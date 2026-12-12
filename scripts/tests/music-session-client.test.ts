import test from 'node:test';
import assert from 'node:assert/strict';
import {attachMusicSession} from '../../lib/music-session-client';
import {MUSIC_SESSION_KEY,markMusicIntent} from '../../lib/music-session';
function fixture(){
 const document=Object.assign(new EventTarget(),{hidden:false}),window=new EventTarget(),values=new Map<string,string>();
 const globals={document,window,navigator:{userAgent:'iPhone',standalone:true},matchMedia:()=>({matches:false}),localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)}};
 const previous=new Map(Object.keys(globals).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 for(const [k,v]of Object.entries(globals))Object.defineProperty(globalThis,k,{configurable:true,value:v});
 const player=Object.assign(new EventTarget(),{readyState:4,currentTime:45,paused:false,ended:false,error:null,volume:.7,muted:false,playbackRate:1.2,calls:0,
   play(this:EventTarget&{calls:number;paused:boolean}){this.calls++;this.paused=false;this.dispatchEvent(new Event('playing'));return Promise.resolve();}});
 const detach=attachMusicSession(player as unknown as HTMLMediaElement,()=>({id:'a',queue:['b','a','c'],shuffle:false,repeat:'all',albumMode:true}));
 player.dispatchEvent(new Event('playing'));
 return {document,window,player,values,finish(){detach();for(const [k,desc]of previous)if(desc)Object.defineProperty(globalThis,k,desc);else Reflect.deleteProperty(globalThis,k);}};
}
test('warm minimize/return keeps the same element and resumes an OS interruption without resetting its clock',async()=>{
 const f=fixture();try{
 f.document.hidden=true;f.document.dispatchEvent(new Event('visibilitychange'));f.window.dispatchEvent(new Event('pagehide'));
 assert.equal(f.player.calls,0);assert.equal(JSON.parse(f.values.get(MUSIC_SESSION_KEY)!).position,45);
 f.player.paused=true;f.player.dispatchEvent(new Event('pause'));
 assert.equal(JSON.parse(f.values.get(MUSIC_SESSION_KEY)!).playing,true);
 f.document.hidden=false;f.document.dispatchEvent(new Event('visibilitychange'));f.window.dispatchEvent(new Event('pageshow'));await Promise.resolve();
 assert.equal(f.player.calls,1);assert.equal(f.player.currentTime,45);assert.equal(f.player.paused,false);
 }finally{f.finish();}
});
test('manual pause, including a lock-screen command, is never undone by returning from a share sheet',async()=>{
 const f=fixture();try{
 f.document.hidden=true;markMusicIntent(f.player as unknown as HTMLMediaElement,false);f.player.paused=true;f.player.dispatchEvent(new Event('pause'));
 f.document.hidden=false;f.document.dispatchEvent(new Event('visibilitychange'));f.window.dispatchEvent(new Event('pageshow'));await Promise.resolve();
 assert.equal(f.player.calls,0);assert.equal(JSON.parse(f.values.get(MUSIC_SESSION_KEY)!).playing,false);
 }finally{f.finish();}
});
test('unavailable storage cannot break music',()=>{
 const f=fixture();try{f.values.clear();const store=globalThis.localStorage;Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){throw Error('disabled');},setItem(){throw Error('disabled');}}});
 assert.doesNotThrow(()=>f.player.dispatchEvent(new Event('playing')));Object.defineProperty(globalThis,'localStorage',{configurable:true,value:store});
 }finally{f.finish();}
});

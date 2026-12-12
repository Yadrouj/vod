import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareAudioShare,audioFileType,shareAudioName,MAX_SHARED_AUDIO_BYTES} from '../../lib/share-audio-file';
test('shared file names are readable, branded and safe; audio sniffing rejects HTML',()=>{
 assert.equal(shareAudioName('آهنگ/هنرمند: زیبا?','mp3'),'آهنگ هنرمند زیبا - SarvNema.mp3');
 assert.deepEqual(audioFileType(new TextEncoder().encode('ID3abc')),{mime:'audio/mpeg',extension:'mp3'});
 assert.deepEqual(audioFileType(new TextEncoder().encode('fLaC1234')),{mime:'audio/flac',extension:'flac'});
 assert.equal(audioFileType(new TextEncoder().encode('<html>Error</html>')),null);
});
test('file sharing fetches only the selected first-party audio, bounds size, cancels and rejects non-audio',async()=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'location');Object.defineProperty(globalThis,'location',{configurable:true,value:{origin:'https://sarvnema.ir'}});
 try{
  const path='/media/music/uploads/'+'a'.repeat(64)+'.mp3',signal=new AbortController().signal;
  let called=0;
  const fetcher=(async(url,options)=>{called++;assert.equal(new URL(String(url)).origin,'https://sarvnema.ir');assert.equal(options?.credentials,'same-origin');return new Response('ID3original-audio',{headers:{'content-type':'audio/mpeg'}});}) as typeof fetch;
  const file=await prepareAudioShare(path,'Title',signal,fetcher);assert.equal(file.name,'Title - SarvNema.mp3');assert.equal(file.type,'audio/mpeg');assert.equal(await file.text(),'ID3original-audio');
  for(const path of ['https://evil.example/song.mp3','//evil.example/song.mp3','/api/admin/session','/download/continue?url=x'])await assert.rejects(prepareAudioShare(path,'Title',signal,fetcher));
  assert.equal(called,1);
  await assert.rejects(prepareAudioShare(path,'Title',signal,(async()=>new Response('no',{headers:{'content-length':String(MAX_SHARED_AUDIO_BYTES+1)}})) as typeof fetch),/۲۰/);
  await assert.rejects(prepareAudioShare(path,'Title',signal,(async()=>new Response('<html>denied</html>')) as typeof fetch),/صوتی معتبر/);
  let cancelled=false;
  const over=new ReadableStream<Uint8Array>({start(controller){controller.enqueue(new Uint8Array(MAX_SHARED_AUDIO_BYTES+1));},cancel(){cancelled=true;}});
  await assert.rejects(prepareAudioShare(path,'Title',signal,(async()=>new Response(over)) as typeof fetch),/۲۰/);assert.equal(cancelled,true);
 }finally{if(previous)Object.defineProperty(globalThis,'location',previous);else Reflect.deleteProperty(globalThis,'location');}
});

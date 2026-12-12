export const MAX_SHARED_AUDIO_BYTES=20*1024*1024;
export function shareAudioName(title:string,extension:string){return (title.normalize('NFKC').replace(/[\\/<>:"|?*\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,120)||'SarvNema')+' - SarvNema.'+extension;}
export function audioFileType(bytes:Uint8Array):{mime:string;extension:string}|null{
  const signature=new TextDecoder('ascii').decode(bytes.slice(0,12));
  if(bytes[0]===255&&(bytes[1]&246)===240)return {mime:'audio/aac',extension:'aac'};
  if(signature.startsWith('ID3')||bytes[0]===255&&(bytes[1]&224)===224)return {mime:'audio/mpeg',extension:'mp3'};
  if(signature.startsWith('fLaC'))return {mime:'audio/flac',extension:'flac'};
  if(signature.startsWith('OggS'))return {mime:'audio/ogg',extension:'ogg'};
  if(signature.startsWith('RIFF')&&signature.slice(8,12)==='WAVE')return {mime:'audio/wav',extension:'wav'};
  if(signature.slice(4,8)==='ftyp')return {mime:'audio/mp4',extension:'m4a'};
  return null;
}
/** Selected catalogue audio only; bounded in memory, never fetch an arbitrary external URL. */
export async function prepareAudioShare(source:string,title:string,signal:AbortSignal,fetcher:typeof fetch=fetch){
  const url=new URL(source,location.origin);
  if(url.origin!==location.origin||!/^\/(?:api\/music\/(?:media|library\/[^/]+)|media\/music\/uploads\/[a-f0-9]+\.mp3)$/.test(url.pathname))throw Error('از گزینهٔ دانلود آهنگ استفاده کن.');
  const response=await fetcher(url.href,{credentials:'same-origin',signal:AbortSignal.any([signal,AbortSignal.timeout(45000)])});
  if(!response.ok||!response.body){await response.body?.cancel();throw Error('دریافت فایل کامل نشد؛ دوباره امتحان کن یا دانلود را بزن.');}
  if(Number(response.headers.get('content-length'))>MAX_SHARED_AUDIO_BYTES){await response.body.cancel();throw Error('برای فایل‌های بیشتر از ۲۰ مگابایت از دانلود استفاده کن.');}
  if(/^(?:text\/|video\/|application\/(?:json|xml))/.test(response.headers.get('content-type')||'')){await response.body.cancel();throw Error('این پاسخ یک فایل صوتی معتبر نیست؛ منبع دیگری را انتخاب کن.');}
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>MAX_SHARED_AUDIO_BYTES)throw Error('حجم فایل بیشتر از ۲۰ مگابایت است؛ از دانلود استفاده کن.');chunks.push(part.value);}}finally{await reader.cancel();}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const type=audioFileType(bytes);if(!type)throw Error('این پاسخ یک فایل صوتی معتبر نیست؛ منبع دیگری را انتخاب کن.');
  return new File([bytes],shareAudioName(title,type.extension),{type:type.mime});
}

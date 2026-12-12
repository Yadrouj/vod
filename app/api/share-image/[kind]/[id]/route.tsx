import {ImageResponse} from 'next/og';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {shareRecord} from '@/lib/share-record';
import {mirroredImageUrl} from '@/lib/image-url';
import {SHARE_ORIGIN} from '@/lib/content-share';
import type {CSSProperties} from 'react';
export const runtime='nodejs';
const font=readFile(path.join(process.cwd(),'public/fonts/IRANSansXFaNum-Bold.ttf'));
const logo=readFile(path.join(process.cwd(),'public/brand/sarvnema-mark.svg'));
// Next's bundled image renderer shapes Persian letters, but does not reorder
// whole RTL words. Lay out words explicitly, retaining contiguous Latin runs.
function CardText({text,style}:{text:string;style?:CSSProperties}){
  const rtl=/^[^A-Za-z\u0600-\u06ff]*[\u0600-\u06ff]/.test(text);
  if(!rtl)return <span style={style}>{text}</span>;
  const words:string[]=[];
  for(const word of text.trim().split(/\s+/)){
    if(!/[\u0600-\u06ff]/.test(word)&&words.length&&!/[\u0600-\u06ff]/.test(words.at(-1)!))words[words.length-1]+=' '+word;
    else words.push(word);
  }
  return <div style={{...style,display:'flex',flexDirection:'row-reverse',flexWrap:'wrap',justifyContent:'flex-start',gap:'2px 9px'}}>{words.map((word,i)=><span key={i} style={{direction:'ltr'}}>{word}</span>)}</div>;
}
async function cover(src:string|null|undefined){
  if(!src)return null;
  const image=mirroredImageUrl(src);if(!image)return null;
  try{
    if(image.startsWith('/')&&!image.startsWith('//')){
      const root=path.join(process.cwd(),'public'),file=path.resolve(root,'.'+decodeURIComponent(image.split('?')[0]));
      if(file.startsWith(root+path.sep)){
        const bytes=await readFile(file).catch(()=>null);
        if(bytes&&bytes.length<=2*1024*1024)return 'data:image/'+(file.endsWith('.png')?'png':file.endsWith('.webp')?'webp':'jpeg')+';base64,'+bytes.toString('base64');
      }
    }
    const url=new URL(image,SHARE_ORIGIN);
    if(url.origin!==SHARE_ORIGIN)return null;
    const r=await fetch(url,{signal:AbortSignal.timeout(4500),redirect:'error'});
    if(!r.ok||!/^image\/(jpeg|png|webp)/.test(r.headers.get('content-type')||''))return null;
    const reader=r.body?.getReader();if(!reader)return null;
    const chunks:Uint8Array[]=[];let n=0;
    try{while(true){const c=await reader.read();if(c.done)break;n+=c.value.length;if(n>2*1024*1024)return null;chunks.push(c.value);}}finally{await reader.cancel();}
    return 'data:'+r.headers.get('content-type')!.split(';')[0]+';base64,'+Buffer.concat(chunks).toString('base64');
  }catch{return null;}
}
export async function GET(_request:Request,{params}:{params:Promise<{kind:string;id:string}>}){
  const {kind,id}=await params;if(kind!=='video'&&kind!=='music')return new Response(null,{status:404});
  const row=await shareRecord(kind,id);if(!row)return new Response(null,{status:404});
  const [face,mark,typeface]=await Promise.all([cover(row.image),logo,font]);
  return new ImageResponse(<div style={{width:'100%',height:'100%',display:'flex',background:'linear-gradient(125deg,#071015,#152824)',color:'#fff',fontFamily:'IranSans',padding:48,gap:44}}>
    <div style={{display:'flex',flexDirection:'column',justifyContent:'space-between',flex:1,minWidth:0}}>
      <div style={{display:'flex',alignItems:'center',gap:12,fontSize:32,color:'#e8d293'}}>
        <img src={'data:image/svg+xml;base64,'+mark.toString('base64')} width={45} height={45} alt=""/><span>سرونما</span><span style={{fontSize:20,color:'#b5c4be'}}>SARVNEMA.IR</span>
      </div>
      <div style={{display:'flex',flexDirection:'column',textAlign:'right',direction:'rtl',gap:15}}>
        <CardText style={{fontSize:25,color:'#dfcd95'}} text={row.label+' | '+row.facts.replaceAll('·','|').slice(0,80)}/>
        <CardText style={{fontSize:row.title.length>42?40:54,lineHeight:1.4}} text={row.title.slice(0,95)}/>
        <CardText style={{fontSize:23,lineHeight:1.6,color:'#cbd6d0'}} text={row.description.slice(0,135)}/>
      </div>
      <div style={{display:'flex',gap:16,fontSize:25,color:'#edd994'}}><CardText text="پخش آنلاین"/><span>|</span><CardText text="دانلود و اطلاعات اثر"/></div>
    </div>
    <div style={{width:390,height:534,display:'flex',alignItems:'center',justifyContent:'center',background:'#ffffff0b',borderRadius:22,overflow:'hidden'}}>
      {face?<img src={face} width={390} height={534} style={{objectFit:kind==='music'?'contain':'cover'}} alt=""/>:<span style={{fontSize:40,color:'#dece96'}}>سرونما</span>}
    </div>
  </div>,{width:1200,height:630,fonts:[{name:'IranSans',data:typeface,weight:700}],headers:{'Cache-Control':'public, max-age=3600, s-maxage=86400'}});
}

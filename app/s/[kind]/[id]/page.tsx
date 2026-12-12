import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import WatchPage from '@/app/watch/[id]/page';
import MusicPage from '@/app/music/[id]/page';
import {shareRecord} from '@/lib/share-record';
import {contentShareImage,contentShareUrl,SHARE_ORIGIN,validEpisodeNumber} from '@/lib/content-share';
type Props={params:Promise<{kind:string;id:string}>;searchParams?:Promise<Record<string,string|string[]|undefined>>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
  const {kind,id}=await params;
  if(kind!=='video'&&kind!=='music')return {};
  const row=await shareRecord(kind,id);if(!row)return {};
  const title=row.title+' | سرونما',description=[row.label,row.facts,row.description,'پخش آنلاین و دانلود در سرونما'].filter(Boolean).join(' · ');
  const image={url:contentShareImage(kind,row.id),width:1200,height:630,alt:row.title+' در سرونما'};
  return {title:{absolute:title},description,alternates:{canonical:SHARE_ORIGIN+row.canonical},robots:{index:false,follow:true},
    openGraph:{title,description,url:contentShareUrl(kind,row.id),siteName:'سرونما',type:'website',images:[image]},
    twitter:{card:'summary_large_image',title,description,images:[image.url]}};
}
export default async function SharedPage({params,searchParams}:Props){
  const {kind,id}=await params;
  if(kind!=='video'&&kind!=='music')notFound();
  const row=await shareRecord(kind,id);if(!row)notFound();
  if(kind==='music')return MusicPage({params:Promise.resolve({id:row.id}),searchParams:Promise.resolve({play:'1'})});
  const q=await searchParams,season=Number(q?.season),episode=Number(q?.episode);
  const selected:Record<string,string>={play:'1'};
  if(validEpisodeNumber(season)&&validEpisodeNumber(episode)){selected.season=String(season);selected.episode=String(episode);}
  return WatchPage({params:Promise.resolve({id:row.id}),searchParams:Promise.resolve(selected)});
}

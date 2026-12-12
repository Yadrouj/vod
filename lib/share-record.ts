import {cache} from 'react';
import {findVodItem,normalizeVodType} from './catalog';
import {findMusicTrack,loadMusicIndex} from './music';
import {cleanSeoText} from './seo';
import {localizedTitle} from './title-display';
import {validShareId,type ShareKind} from './content-share';

export const shareRecord=cache(async(kind:ShareKind,id:string)=>{
  if(!validShareId(id))return null;
  if(kind==='music'){
    const track=findMusicTrack(await loadMusicIndex(),id);
    if(!track)return null;
    return {id:track.id,title:track.persianTitle||track.title,label:track.kind==='video'?'موزیک‌ویدئو':'آهنگ',
      description:cleanSeoText(track.description,150)||'پخش '+(track.persianTitle||track.title)+' از '+track.artists.map(a=>a.name).join('، '),
      facts:track.artists.map(a=>a.name).join('، '),image:track.coverUrl,canonical:'/music/'+track.id};
  }
  const item=await findVodItem(id);
  // Public descriptive metadata may still be shared for a restricted title.
  // WatchPage remains the authority that denies its playback and downloads.
  if(!item)return null;
  return {id:item.imdbCode,title:localizedTitle(item,'fa'),label:normalizeVodType(item.type)==='series'?'سریال':'فیلم',
    description:cleanSeoText(item.persianOverview||item.overview,150),
    facts:[item.year,item.imdbRating?'IMDb '+item.imdbRating.toFixed(1):null].filter(Boolean).join(' · '),
    image:item.posterUrl||item.backdropUrl,canonical:'/'+item.imdbCode};
});

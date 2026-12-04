import Link from 'next/link';
import room from '@/lib/data/listening-room.json';
import {resolveMoodPlaylistTracks} from '@/lib/mood-playlists';
import {EditionPlay} from './edition-play';
export async function EditionFeature(){
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const n=Math.floor(Date.parse(day+'T00:00:00Z')/86400000)||0;
  const p=room.playlists[n%room.playlists.length], tracks=await resolveMoodPlaylistTracks(p,p.trackIds);
  if(!tracks.length)return null;
  return <section className="music-daily-edition" aria-label="میکس امروز"><div><small>میکس امروز · {p.mood}</small><h2><Link href={'/music/collections/'+p.id}>{p.title}</Link></h2><p>{p.artists.join('، ')} · {tracks.length.toLocaleString('fa-IR')} قطعه</p></div><EditionPlay tracks={tracks}/></section>;
}

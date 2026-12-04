'use client';
import {Play} from 'lucide-react';
import {useMusicPlayback} from './music-playback-provider';
import type {MusicTrack} from '@/lib/music-types';
export function EditionPlay({tracks}:{tracks:MusicTrack[]}){
  const {play}=useMusicPlayback();
  if(!tracks.length)return null;
  return <button className="music-edition-play" type="button" onClick={()=>play({track:tracks[0],queue:tracks.slice(1),albumMode:true})}><Play size={17} fill="currentColor" aria-hidden/>پخش میکس امروز</button>;
}

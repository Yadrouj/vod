"use client";

import { LoaderCircle, Pause, Play } from "lucide-react";
import { useState } from "react";
import { useMusicPlayback } from "./music-playback-provider";
import { hasMusicPlayback } from "@/lib/music-availability";
import type { MusicTrack } from "@/lib/music-types";

export function MusicCardPlay({id,title}:{id:string;title:string}) {
  const playback=useMusicPlayback();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const active=playback.activeId===id;
  async function activate() {
    if(active){playback.toggle();return;}
    setBusy(true);setError(false);
    try {
      const response=await fetch("/api/music/tracks?ids="+encodeURIComponent(id));
      if(!response.ok)throw Error("Track unavailable");
      const data: {tracks:MusicTrack[]} = await response.json();
      const track=data.tracks.find(item=>item.id===id);
      if(!track||!hasMusicPlayback(track))throw Error("Track unavailable");
      playback.play({track});
    } catch {setError(true);}
    finally {setBusy(false);}
  }
  const label=active&&playback.playing?"Pause":"Play";
  return <button className="music-card-direct-play" type="button" disabled={busy} onClick={()=>void activate()} aria-label={label+" "+title} title={error?"Playback unavailable — open title for sources":label+" "+title}>
    {busy?<LoaderCircle size={20} className="music-card-spin"/>:active&&playback.playing?<Pause size={20} fill="currentColor"/>:<Play size={20} fill="currentColor"/>}
  </button>;
}

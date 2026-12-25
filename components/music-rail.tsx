import Link from "next/link";
import { Headphones } from "lucide-react";
import { MusicCard } from "@/components/music-card";
import { MusicHorizontalRail } from "@/components/music-horizontal-rail";
import { selectMusicShelfTracks } from "@/lib/music";
import type { MusicTrack } from "@/lib/music-types";
import type { Locale } from "@/lib/i18n";
import {requestedMusic} from '@/lib/musicdel-selections';

export function MusicRail({ tracks,locale='fa' }: { tracks: MusicTrack[];locale?:Locale }) {
  const visibleTracks = [...requestedMusic,...selectMusicShelfTracks(tracks.filter((track) => track.kind === "track" && !requestedMusic.some(t=>t.id===track.id)), 10)];
  if (!visibleTracks.length) return null;
  return (
    <section className="music-rail-home" data-media-theme="music">
      <div className="section-heading music-rail-heading">
        <div><p><Headphones size={15} /> SARVNEMA MUSIC</p><h2>{locale==='fa'?'انتخاب‌های موسیقی سرونما':locale === "hi" ? "SarvNema के चुनिंदा गाने" : 'SarvNema music picks'}</h2><span>{locale==='fa'?'دو اجرای ویژه، انتخاب‌های تازهٔ ترکی و ریمیکس؛ با پخش مستقیم.':locale === "hi" ? "ख़ास रिकॉर्डिंग, तुर्की संगीत और रीमिक्स।" : 'Featured recordings, Turkish selections and remixes.'}</span></div>
        <Link className="music-view-all" href="/music">{locale==='fa'?'همهٔ موسیقی‌ها':locale === "hi" ? "संगीत खोजें" : 'Explore music'}</Link>
      </div>
      <MusicHorizontalRail className="music-rail-list" label={locale === "hi" ? "नया ईरानी संगीत" : locale === "fa" ? "موسیقی تازهٔ ایرانی" : "Fresh Iranian music"}>
        {visibleTracks.map(track => <MusicCard key={track.id} track={track} />)}
      </MusicHorizontalRail>
    </section>
  );
}

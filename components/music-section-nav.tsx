"use client";

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {Compass,Headphones,Library,Users} from 'lucide-react';

const sections=[['/music','کشف',Compass],['/music/collections','مجموعه‌ها',Library],['/music/artists','هنرمندان',Users],['/music/playlists','فهرست‌های من',Headphones]] as const;
export function MusicSectionNav(){
  const path=usePathname();
  return <nav className="music-section-tabs" aria-label="مسیرهای موسیقی" dir="rtl">
    {sections.map(([href,label,Icon])=><Link href={href} key={href} prefetch={false} aria-current={(href==='/music'?path===href:path===href||path.startsWith(href+'/'))?'page':undefined}><Icon size={17} aria-hidden="true"/>{label}</Link>)}
  </nav>;
}

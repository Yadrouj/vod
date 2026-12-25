import Link from "next/link";
import { YALDA_PLAYLIST_HREF } from "@/lib/yalda";
import type { Locale } from "@/lib/i18n";
import { yaldaPlaylist } from "@/lib/yalda-playlist";
import { Play } from "lucide-react";

export function YaldaPlaylistLink({ locale }: { locale: Locale }) {
  return <Link href={YALDA_PLAYLIST_HREF} prefetch={false} className="yalda-playlist-link">
    <img src="/brand/yalda-pomegranate.svg" width={23} height={23} alt="" />
    <span>{locale === "fa" ? "پلی‌لیست یلدا" : locale === "hi" ? "यल्दा प्लेलिस्ट" : "Yalda playlist"}</span>
  </Link>;
}

export function YaldaMusicFeature({ locale }: { locale: Locale }) {
  const fa=locale==="fa";
  return <Link href={YALDA_PLAYLIST_HREF} prefetch={false} className="yalda-music-feature" data-yalda-music-feature>
    <img src="/brand/yalda-playlist.svg" width={82} height={82} alt="" />
    <span><small>{fa?"انتخاب سرونما · شب چله":locale === "hi" ? "SarvNema की पसंद · यल्दा" : "SarvNema picks · Yalda"}</small>
      <strong>{fa?"پلی‌لیست شب یلدا":locale === "hi" ? "यल्दा की रात के गाने" : "Yalda Night playlist"}</strong>
      <span>{yaldaPlaylist.trackIds.length.toLocaleString(fa?"fa-IR":locale === "hi" ? "hi-IN" : "en-US")} {fa?"قطعه · ترانه، ریمیکس و میکس دورهمی":locale === "hi" ? "ट्रैक · गाने, रीमिक्स और डीजे सेट" : "tracks · songs, remixes & DJ sets"}</span></span>
    <i aria-hidden="true"><Play size={18} fill="currentColor"/></i>
  </Link>;
}

import Link from "next/link";
import { YALDA_PLAYLIST_HREF } from "@/lib/yalda";
import type { Locale } from "@/lib/i18n";

export function YaldaPlaylistLink({ locale }: { locale: Locale }) {
  return <Link href={YALDA_PLAYLIST_HREF} prefetch={false} className="yalda-playlist-link">
    <img src="/brand/yalda-pomegranate.svg" width={23} height={23} alt="" />
    <span>{locale === "fa" ? "پلی‌لیست یلدا" : "Yalda playlist"}</span>
  </Link>;
}

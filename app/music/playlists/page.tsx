import type { Metadata } from "next";
import Link from "next/link";
import { MusicPlaylistStudio } from "@/components/music-playlist-studio";
import { titleMetadata } from "@/lib/seo";

export const metadata: Metadata = titleMetadata({
  title: "ساخت و اشتراک پلی‌لیست موسیقی",
  description: "پلی‌لیست موسیقی شخصی یا عمومی بسازید، آهنگ‌ها را جستجو و اضافه کنید و آن‌ها را پشت سر هم یا Shuffle پخش کنید.",
  pathname: "/music/playlists",
  keywords: ["ساخت پلی لیست", "پلی لیست موسیقی", "اشتراک پلی لیست", "پخش پشت سر هم آهنگ", "Shuffle موسیقی"],
});

export default function MusicPlaylistsPage() {
  return <main className="shell music-playlists-page" dir="rtl"><section className="wrap"><header className="music-catalog-mast"><small>کتابخانهٔ شخصی</small><h1>میکس‌های من</h1><p>ترتیب آهنگ‌ها را خودت بچین. برای خودت نگه دار یا با یک لینک به اشتراک بگذار.</p><Link href="/music/collections?room=1">اول یک میکس آماده بشنو ←</Link></header><MusicPlaylistStudio /></section></main>;
}

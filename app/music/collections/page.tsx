import Link from "next/link";
import { MoodCollections } from "@/components/mood-collections";
import { loadMoodPlaylists } from "@/lib/mood-playlists";
import { titleMetadata } from "@/lib/seo";
import styles from "@/components/music-refresh.module.css";
import {ListeningRoom,roomMoods} from '@/components/listening-room';
export const dynamic = "force-dynamic";
export const metadata = titleMetadata({ title: "پلی‌لیست سفر، ورزش، تمرکز و موسیقی غمگین", description: "گلچین موسیقی فارسی و بین‌المللی با هنرمندها و کاورهای متنوع؛ برای جاده، ورزش، آرامش و تمرکز، با پخش پیوسته.", pathname: "/music/collections" });
export default async function CollectionsPage({searchParams}:{searchParams:Promise<{room?:string;mood?:string}>}) {
  const params=await searchParams;
  if(params.room==='1') return <main className={`shell ${styles.page}`} dir="rtl"><div className="wrap"><Link className="music-back" href="/music/collections">همهٔ مجموعه‌ها ←</Link><h1>میکس‌های تحریریه</h1><ListeningRoom all mood={roomMoods.includes(params.mood||'')?params.mood:undefined}/></div></main>;
  const index = await loadMoodPlaylists();
  return <main className={`shell ${styles.page}`} dir="rtl"><div className="wrap"><header className="music-catalog-mast"><small>کتابخانهٔ سرونما</small><h1>قفسهٔ پلی‌لیست‌ها</h1><p>{index.playlists.length.toLocaleString("fa-IR")} پلی‌لیست · {index.uniqueTracks.toLocaleString("fa-IR")} قطعهٔ متفاوت</p><Link href="/music/collections?room=1">ورود به اتاق شنیدن ←</Link></header><MoodCollections playlists={index.playlists} /><Link href="/music/playlists">پلی‌لیست خودت را بساز ↗</Link></div></main>;
}

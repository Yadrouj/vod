import Link from "next/link";
import { ArrowUpRight, Camera, MoonStar, Send } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import { instagramProfile, isYaldaSeason } from "@/lib/yalda";
import styles from "./yalda-banner.module.css";

export function YaldaBanner({ locale }: { locale: Locale }) {
  if (!isYaldaSeason()) return null;
  const fa = locale === "fa";
  const instagram = instagramProfile();
  return <section className={styles.banner} dir={fa ? "rtl" : "ltr"} aria-labelledby="yalda-title" data-yalda-banner>
    <div className={styles.copy}>
      <span className={styles.kicker}><MoonStar size={16} aria-hidden />{fa ? "ویژهٔ شب یلدا" : "Yalda Night Special"}</span>
      <h2 id="yalda-title">{fa ? "یلدا با سرونما" : "Yalda with SarvNema"}</h2>
      <p>{fa ? "بلندترین شب سال رو با یک فیلم، یک ترانه و آدم‌های دوست‌داشتنی‌ات بگذرون. برای پیشنهادهای شب یلدا، توی شبکه‌های اجتماعی هم کنارمون باش." :
        "Spend the longest night of the year with a film, a good song, and your favorite people. Join us for Yalda picks and updates."}</p>
      <nav aria-label={fa ? "شبکه‌های اجتماعی سرونما" : "SarvNema social channels"} className={styles.social}>
        <a href="https://t.me/sarvnema" target="_blank" rel="noreferrer"><Send size={18} aria-hidden />{fa ? "عضویت در تلگرام" : "Join Telegram"}<ArrowUpRight size={15} aria-hidden /></a>
        {instagram && <a href={instagram} target="_blank" rel="noreferrer"><Camera size={18} aria-hidden />{fa ? "دنبال کردن در اینستاگرام" : "Follow on Instagram"}<ArrowUpRight size={15} aria-hidden /></a>}
      </nav>
      <nav aria-label={fa ? "پیشنهادهای تماشا و شنیدن" : "Explore Yalda picks"} className={styles.explore}>
        <Link href="/browse">{fa ? "فیلم و سریال" : "Films & series"}</Link>
        <Link href="/music">{fa ? "موسیقی" : "Music"}</Link>
        <Link href="/documentaries">{fa ? "مستندها" : "Documentaries"}</Link>
      </nav>
    </div>
  </section>;
}

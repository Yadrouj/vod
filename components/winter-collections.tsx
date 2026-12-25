import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import { mirroredImageUrl } from "@/lib/image-url";
import { winterCollections } from "@/lib/winter-music";
import { WinterCollectionGrid } from "./winter-collection-grid";
import styles from "./winter-collections.module.css";

const copy: Record<string, Record<Locale, string> & { title: string; titleHi: string }> = {
  "reels-picks": {
    title: "Reels picks", titleHi: "रील्स की पसंद", hi: "Instagram से हमारी टीम के चुने हुए गाने", en: "Editors’ picks from Instagram tags", fa: "انتخاب تحریریه از تگ اینستاگرام",
  },
  "persian-pulse": {
    title: "Persian Pulse", titleHi: "ईरानी धुनें", hi: "ईरान में इन दिनों लोकप्रिय गाने", en: "Recent Iranian favourites", fa: "محبوب‌های این روزهای ایران",
  },
  "music-video-premieres": {
    title: "Music videos", titleHi: "म्यूज़िक वीडियो", hi: "संग्रह में जोड़े गए नए वीडियो", en: "New to the video archive", fa: "تازه‌های آرشیو ویدیو",
  },
  "just-added-iran": {
    title: "Just added · Iran", titleHi: "नए ईरानी गाने", hi: "संगीत संग्रह में हाल ही में शामिल", en: "New in the music archive", fa: "تازه‌واردهای آرشیو موسیقی",
  },
  "winter-drive": {
    title: "Winter drive", titleHi: "सर्दियों का सफ़र", hi: "ठंड के दिनों में सफ़र के साथी", en: "For the road on cold days", fa: "همراه جاده در روزهای سرد",
  },
  "familiar-voices": {
    title: "Familiar voices", titleHi: "जानी-पहचानी आवाज़ें", hi: "मोईन से हायदेह तक", en: "From Moein to Hayedeh", fa: "از معین و هایده تا ابی و مهستی",
  },
};

export function WinterCollections({ locale, catalogue = false }: { locale: Locale; catalogue?: boolean }) {
  const fa = locale === "fa";
  const Arrow = fa ? ArrowLeft : ArrowRight;
  // Keep track IDs and source metadata on the server until someone presses Play.
  const cards = winterCollections.filter(item => item.trackIds.length).map(item => {
    const text = copy[item.id];
    const cover = item.covers.find(Boolean);
    return {
      id: item.id,
      title: fa ? item.title : (locale === "hi" ? text?.titleHi : text?.title) ?? item.title,
      caption: text?.[locale] ?? item.mood,
      count: new Set(item.trackIds).size,
      image: cover ? mirroredImageUrl(cover) : null,
    };
  });
  if (!cards.length) return null;
  return <section className={styles.shelf} dir={fa ? "rtl" : "ltr"} lang={locale}
    data-winter-collections="" aria-labelledby="winter-collections-heading">
    <header className={styles.heading}>
      <h2 id="winter-collections-heading">{fa ? "منتخب سرونما" : locale === "hi" ? "SarvNema की पसंद" : "SarvNema picks"}</h2>
      {!catalogue && <Link href="/music/collections" prefetch={false}>
        {fa ? "همهٔ پلی‌لیست‌ها" : locale === "hi" ? "सभी प्लेलिस्ट" : "All playlists"}<Arrow size={17} aria-hidden />
      </Link>}
    </header>
    <WinterCollectionGrid cards={cards} locale={locale} />
  </section>;
}

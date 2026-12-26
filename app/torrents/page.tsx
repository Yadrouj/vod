import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Bookmark, FolderSearch } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageToggle } from "@/components/language-toggle";
import { getLocale } from "@/lib/server-locale";
import { archiveTypes } from "@/lib/archive-torrents";
import { indexedExtResults } from "@/lib/ext-torrent-index";
import { TorrentSearch } from "@/components/torrent-search";
import { TorrentTelegram } from "@/components/torrent-telegram";
import styles from "@/components/torrent-search.module.css";

export const metadata: Metadata = {
  title: "جستجوی تورنت | SarvNema Torrent Search",
  robots: { index: false, follow: false },
};

export default async function TorrentsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [locale, params] = await Promise.all([getLocale(), searchParams]);
  const fa = locale === "fa";
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const item = typeof params.item === "string" ? params.item.trim().slice(0, 101) : "";
  const kind = archiveTypes.find(k => k === params.type) ?? "all";
  const view = params.view === "saved" || params.view === "directory" ? params.view : "search";
  const indexed = view === "search" && !item ? indexedExtResults(query, kind) : [];
  const Back = fa ? ArrowRight : ArrowLeft;
  return <main dir={fa ? "rtl" : "ltr"} className={styles.page} data-queried={Boolean(query || item)}>
    <header className={styles.header}>
      <BrandLogo locale={locale} compact />
      <Link href="/discover" prefetch={false}><Back size={16} />{fa ? "جستجوی آثار" : locale === "hi" ? "नाम से खोजें" : "Find a title"}</Link>
      <LanguageToggle locale={locale} />
    </header>
    <section className={styles.hero}>
      <div className={styles.symbol}><FolderSearch size={32} aria-hidden /></div>
      <h1>{fa ? "جستجوی تورنت" : locale === "hi" ? "टॉरेंट खोजें" : "Torrent search"}</h1>
      <p>{fa ? "فایل تورنت را پیدا کنید، ذخیره کنید یا برای دیگران بفرستید." : locale === "hi" ? "टॉरेंट फ़ाइल खोजें, सेव करें या किसी को भेजें।" : "Find a torrent file, save it or send it to someone."}</p>
    </section>
    <nav className={styles.tabs} aria-label={fa ? "فهرست‌های تورنت" : locale === "hi" ? "टॉरेंट के विकल्प" : "Torrent tools"}>
      <Link href="/torrents" aria-current={view === "search" ? "page" : undefined}>{fa ? "جستجو" : locale === "hi" ? "खोजें" : "Search"}</Link>
      <Link href="/torrents?view=directory" aria-current={view === "directory" ? "page" : undefined}>{fa ? "پوشهٔ وب" : locale === "hi" ? "वेब फ़ोल्डर" : "Web directory"}</Link>
      <Link data-torrent-saved href="/torrents?view=saved" aria-current={view === "saved" ? "page" : undefined}>
        <Bookmark size={15} aria-hidden />{fa ? "ذخیره‌شده‌ها" : locale === "hi" ? "सेव किए गए" : "Saved"}
      </Link>
      <TorrentTelegram locale={locale} />
    </nav>
    <TorrentSearch key={JSON.stringify([locale,view,kind,item,query])} {...{locale,view,kind,item,query,indexed}} />
    <p className={styles.foot}>{fa ? "فایل ‎.torrent فقط اطلاعات انتقال را دارد. برای دریافت محتوا در گفت‌وگوی خصوصی با ربات، گزینهٔ تلگرام را بزنید و فایل را انتخاب کنید. فقط محتوایی را دریافت کنید که اجازهٔ انتقالش را دارید." : locale === "hi" ? ".torrent में सिर्फ़ ट्रांसफ़र की जानकारी होती है। निजी चैट में फ़ाइल पाने के लिए Telegram चुनें। सिर्फ़ वही सामग्री भेजें जिसकी आपको अनुमति है।" : "A .torrent file contains transfer details. Choose Telegram to receive a file in your private bot chat. Only transfer material you have permission to share."}</p>
  </main>;
}

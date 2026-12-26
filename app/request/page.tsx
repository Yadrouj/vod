import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, TicketPlus } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageToggle } from "@/components/language-toggle";
import { getLocale } from "@/lib/server-locale";
import { MediaRequestForm } from "./media-request-form";
import styles from "./request.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale(), fa = locale === "fa";
  return {
    title: fa ? "درخواست فیلم، سریال و موسیقی" : locale === "hi" ? "फ़िल्म, सीरीज़ या गाने का अनुरोध करें" : "Request a film, series or song",
    description: fa
      ? "عنوانی را در موتور جستجوی سرونما پیدا نکردید؟ نام اثر و هر سرنخی از محل پخش آن را برای ما بفرستید."
      : locale === "hi" ? "SarvNema पर कुछ नहीं मिला? हमें नाम और उपलब्धता से जुड़ी जानकारी भेजें।" : "Missing something in SarvNema search? Send us the title and any clues about where it’s available.",
    alternates: { canonical: "/request" },
    robots: { index: false, follow: true },
  };
}

export default async function RequestPage({ searchParams }: {
  searchParams: Promise<{ kind?: string | string[]; q?: string | string[]; source?: string | string[] }>;
}) {
  const [locale, { kind, q, source }] = await Promise.all([getLocale(), searchParams]);
  const fa = locale === "fa";
  const Back = fa ? ArrowRight : ArrowLeft;
  const initialKind = kind === "series" || kind === "music" ? kind : "film";
  const initialTitle = typeof q === "string" ? q.trim().slice(0, 160) : "";
  const initialSource=typeof source==="string"?source.slice(0,600):"";
  return (
    <main className={styles.page} dir={fa ? "rtl" : "ltr"}>
      <header className={styles.header}>
        <BrandLogo locale={locale} compact />
        <LanguageToggle locale={locale} />
        <Link href="/" className={styles.home} aria-label={fa ? "خانه" : locale === "hi" ? "होम" : "Home"}>
          <Back size={17} aria-hidden />
          <span>{fa ? "خانه" : locale === "hi" ? "होम" : "Home"}</span>
        </Link>
      </header>
      <div className={styles.ticket}>
        <div className={styles.intro}>
          <TicketPlus size={39} strokeWidth={1.5} aria-hidden />
          <h1>{fa ? "درخواست فیلم، سریال یا موسیقی" : locale === "hi" ? "फ़िल्म, सीरीज़ या गाने का अनुरोध करें" : "Request a film, series or song"}</h1>
          <p>{fa
            ? "در سرونما پیدایش نکردید؟ نام اثر کافی است. اگر می‌دانید کجا پخش می‌شود، آن را هم بنویسید تا راحت‌تر پیدایش کنیم."
            : locale === "hi" ? "SarvNema पर नहीं मिला? बस नाम लिखें। अगर आप जानते हैं कि यह कहाँ उपलब्ध है, तो हमें बताइए। इससे खोजने में मदद मिलेगी।" : "Couldn’t find it on SarvNema? A title is enough. If you know where it’s available, a hint can help us find it."}</p>
        </div>
        <MediaRequestForm
          initialSource={initialSource}
          key={initialKind + "/" + initialTitle}
          locale={locale}
          initialKind={initialKind}
          initialTitle={initialTitle}
        />
      </div>
    </main>
  );
}

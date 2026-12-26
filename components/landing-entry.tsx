import Link from "next/link";
import Form from "next/form";
import { CirclePlus, Sparkles, ChevronLeft, ChevronRight } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import { BrandLogo } from "./brand-logo";
import { LanguageToggle } from "./language-toggle";
import { AppsLink } from "./apps-link";
import styles from "./landing-entry.module.css";

/** Always in the first response, even while the shelves are warming up. */
export function LandingEntry({locale}:{locale:Locale}) {
  const fa = locale === "fa";
  const Arrow = fa ? ChevronLeft : ChevronRight;
  return <section className={styles.band} aria-labelledby="sarvnema-intro">
    <div className={styles.entry}>
      <div className={styles.intro}>
        <h1 id="sarvnema-intro" className="sr-only">{fa ? "سرونما، موتور جستجوی فیلم، سریال و موسیقی" : locale === "hi" ? "SarvNema पर फ़िल्में, सीरीज़ और संगीत खोजें" : "SarvNema · Film, series and music search engine"}</h1>
        <BrandLogo locale={locale} compact showSlogan={false}/>
      </div>
      <Form className={styles.find} data-search-surface="" role="search" action="/discover" prefetch={false}>
        <Link className={styles.spark} prefetch={false} href="/discover"
          title={fa ? "نمونه‌های جستجوی توصیفی" : locale === "hi" ? "विवरण से खोजने के उदाहरण" : "Try a search by description"}
          aria-label={fa ? "نمونه‌های جستجوی توصیفی" : locale === "hi" ? "विवरण से खोजने के उदाहरण" : "Try a search by description"}>
          <Sparkles size={20} aria-hidden />
        </Link>
        <input name="q" type="search" dir="auto" minLength={2} maxLength={160} enterKeyHint="search"
          aria-label={fa ? "جستجو با اسم یا توضیح فیلم، سریال و موسیقی" : locale === "hi" ? "नाम या विवरण से फ़िल्में, सीरीज़ और संगीत खोजें" : "Search films, series and music by name or description"}
          placeholder={fa ? "نام، بازیگر، داستان یا صحنه…" : locale === "hi" ? "नाम, कलाकार, कहानी या सीन…" : "Title, actor, plot or scene…"} />
        <button type="submit">{fa ? "بگرد" : locale === "hi" ? "खोजें" : "Find"}<Arrow size={17} aria-hidden /></button>
      </Form>
      <div className={styles.actions}>
        <Link className={styles.request} href="/request" prefetch={false} aria-label={fa ? "درخواست اثر" : locale === "hi" ? "फ़रमाइश करें" : "Request a title"}>
          <CirclePlus size={18} aria-hidden /><span>{fa ? "درخواست" : locale === "hi" ? "फ़रमाइश" : "Request"}</span>
        </Link>
        <AppsLink locale={locale}/>
        <LanguageToggle locale={locale}/>
      </div>
    </div>
  </section>;
}

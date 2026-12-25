"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChevronDown, Globe2, LoaderCircle } from "lucide-react";
import { getDictionary, isLocale, isRtl, SUPPORTED_LOCALES, type Locale } from "@/lib/i18n";
import styles from "./language-toggle.module.css";

const short = { en: "EN", fa: "فا", hi: "हिंदी" };
const failed = {
  en: "Couldn’t change the language. Try again.",
  fa: "تغییر زبان انجام نشد. دوباره امتحان کنید.",
  hi: "भाषा नहीं बदल सकी। फिर से कोशिश करें।",
};

export function LanguageToggle({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(false);
  const t = getDictionary(locale);

  function changeLocale(nextLocale: string) {
    if (!isLocale(nextLocale) || nextLocale === locale || pending) return;

    setError(false);
    startTransition(async () => {
      try {
        const response = await fetch("/api/locale", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ locale: nextLocale }),
        });
        if (!response.ok || (await response.json()).locale !== nextLocale) throw new Error();
        router.refresh();
      } catch {
        setError(true);
      }
    });
  }

  return (
    <div className={"language-toggle " + styles.selector} data-active={locale} aria-busy={pending}>
      <span className={styles.caption} aria-hidden="true" dir="ltr">
        {pending ? <LoaderCircle size={16} className={styles.spinner} /> : <Globe2 size={16} />}
        <span lang={locale}>{short[locale]}</span>
        <ChevronDown size={13} />
      </span>
      <select value={locale} disabled={pending} aria-label={t.title.language} title={t.title.language}
        onChange={event => changeLocale(event.currentTarget.value)} onBlur={() => setError(false)}>
        {SUPPORTED_LOCALES.map(code => <option value={code} key={code} lang={code} dir={isRtl(code) ? "rtl" : "ltr"}>
          {getDictionary(code).localeName}
        </option>)}
      </select>
      {error && <span role="alert" className={styles.error}>{failed[locale]}</span>}
    </div>
  );
}

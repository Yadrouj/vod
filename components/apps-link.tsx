import { Download } from "lucide-react";
import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import styles from "./apps-link.module.css";

export function AppsLink({ locale }: { locale: Locale }) {
  const { label, title } = {
    fa: { label: "نصب اپ", title: "نصب اپ سرونما" },
    hi: { label: "ऐप लें", title: "SarvNema ऐप लें" },
    en: { label: "Get app", title: "Get the SarvNema app" },
  }[locale];
  return <Link href="/apps" prefetch={false} className={styles.link}
    aria-label={title}>
    <Download size={18} strokeWidth={2.5} aria-hidden />{label}
  </Link>;
}

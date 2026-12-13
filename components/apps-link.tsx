import { Download } from "lucide-react";
import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import styles from "./apps-link.module.css";

export function AppsLink({ locale }: { locale: Locale }) {
  const fa = locale === "fa";
  return <Link href="/apps" prefetch={false} className={styles.link}
    aria-label={fa ? "نصب اپلیکیشن سرونما" : "Get the SarvNema apps"}>
    <Download size={17} aria-hidden />{fa ? "نصب اپ" : "Get app"}
  </Link>;
}

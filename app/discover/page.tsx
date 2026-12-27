import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CirclePlus } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageToggle } from "@/components/language-toggle";
import { getLocale } from "@/lib/server-locale";
import { discoverKind, searchActionHref } from "@/lib/discover-links";
import { torrentFormRedirect } from "@/lib/torrent-links";
import { Finder } from "./finder";
import styles from "./finder.module.css";

export const metadata: Metadata = {
  title: "جستجوی توصیفی فیلم، سریال و موسیقی | سرونما",
  robots: { index: false, follow: true },
};

export default async function DiscoverPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const torrent = torrentFormRedirect(params);
  if (torrent) redirect(torrent);
  const locale = await getLocale();
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 160) : "";
  const kind = discoverKind(typeof params.kind === "string" ? params.kind : undefined);
  const fa = locale === "fa";
  return <main className={styles.page} dir={fa ? "rtl" : "ltr"}>
    <header>
      <BrandLogo compact locale={locale} />
      <LanguageToggle locale={locale} />
      <Link href={searchActionHref("/request", query, kind)} prefetch={false}>
        <CirclePlus aria-hidden size={17} />{fa ? "درخواست اثر" : locale === "hi" ? "अनुरोध भेजें" : "Request a title"}
      </Link>
    </header>
    <Finder key={JSON.stringify([locale,kind,query])} query={query} kind={kind} locale={locale} />
  </main>;
}

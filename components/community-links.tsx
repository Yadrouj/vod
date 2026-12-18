"use client";

import { ArrowUpRight, Camera, Globe2, Send } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { Locale } from "@/lib/i18n";
import { isYaldaSeason } from "@/lib/yalda";
import { ResponsiveDialog } from "./responsive-dialog";
import styles from "./site-section-links.module.css";

const campaignKey = "sarvnema-community-2026-yalda";
let seenInSession = false;
function hasSeenInvite() {
  try { return seenInSession || localStorage.getItem(campaignKey) === "seen"; }
  catch { return seenInSession; }
}
function markInviteSeen() {
  seenInSession = true;
  try { localStorage.setItem(campaignKey, "seen"); } catch { /* Storage can be disabled. */ }
}

type Props = { locale: Locale; alternate: string; instagram: string | null; yaldaMode: string };
export function CommunityLinks({ locale, alternate, instagram, yaldaMode }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const fa = locale === "fa";
  const title = fa ? "شبکه‌های اجتماعی و نشانی سرونما" : "SarvNema links & social channels";
  const description = fa ? "خبرهای تازه و پیشنهادهای تماشا و شنیدن را دنبال کن. اگر نشانی اصلی باز نشد، نشانی جایگزین را امتحان کن." :
    "Follow us for new releases and picks. If the main site is unavailable, try the alternate address.";

  useEffect(() => {
    if ((pathname !== "/" && pathname !== "/music") || hasSeenInvite() || !isYaldaSeason(Date.now(), yaldaMode)) return;
    const timer = window.setTimeout(() => {
      if (hasSeenInvite() || !isYaldaSeason(Date.now(), yaldaMode) || document.hidden ||
        document.querySelector("dialog[open], [role='dialog'][aria-modal='true'], [data-media-dialog-open], input:focus, textarea:focus, [contenteditable='true']:focus") ||
        [...document.querySelectorAll("audio, video")].some(media => !(media as HTMLMediaElement).paused)) return;
      markInviteSeen();
      setOpen(true);
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [pathname, yaldaMode]);

  const links = <>
    <a href="https://t.me/sarvnema" target="_blank" rel="noreferrer"><Send size={16} aria-hidden />{fa ? "کانال تلگرام" : "Telegram channel"}<ArrowUpRight size={13} aria-hidden /></a>
    {instagram && <a href={instagram} target="_blank" rel="noreferrer"><Camera size={16} aria-hidden />{fa ? "اینستاگرام" : "Instagram"}<ArrowUpRight size={13} aria-hidden /></a>}
    <a href={alternate} target="_blank" rel="noreferrer"><Globe2 size={16} aria-hidden />{fa ? "نشانی جایگزین" : "Alternate address"} <bdi>{new URL(alternate).hostname}</bdi><ArrowUpRight size={13} aria-hidden /></a>
  </>;

  return <section className={styles.community} aria-label={title} data-community-footer dir={fa ? "rtl" : "ltr"}>
    <strong>{title}</strong>
    <nav aria-label={title}>{links}</nav>
    <button className={styles.communityTrigger} type="button" aria-haspopup="dialog" onClick={() => { markInviteSeen(); setOpen(true); }}>
      {fa ? "راهنمای دسترسی" : "Access information"}
    </button>
    <ResponsiveDialog open={open} onClose={() => setOpen(false)} title={title} description={description}
      dir={fa ? "rtl" : "ltr"} closeLabel={fa ? "بستن" : "Close"} className="community-dialog"
      footer={<button type="button" onClick={() => setOpen(false)}>{fa ? "ادامه در سرونما" : "Continue to SarvNema"}</button>}>
      <nav className={styles.dialogLinks} aria-label={title}>{links}</nav>
    </ResponsiveDialog>
  </section>;
}

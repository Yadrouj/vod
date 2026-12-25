"use client";

import { ArrowLeft, ArrowRight, MonitorPlay, Pause, Play, Smartphone, TabletSmartphone } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Locale } from "@/lib/i18n";
import { ResponsiveDialog } from "./responsive-dialog";
import styles from "./access-notice.module.css";

const seconds = 10;
const subscribe = () => () => {};

// The destination is fixed by the server, never read from a query parameter.
function continueToSite(origin: string) {
  window.location.replace(origin + "/" + window.location.search + window.location.hash);
}

export function AccessNotice({ locale, origin, cookieName }: { locale: Locale; origin: string; cookieName: string }) {
  const fa = locale === "fa";
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const [open, setOpen] = useState(true);
  const [paused, setPaused] = useState(false);
  const [remaining, setRemaining] = useState(seconds);
  const Arrow = fa ? ArrowLeft : ArrowRight;
  const platforms = [
    { anchor: "android-mobile", label: fa ? "اندروید" : "Android", Icon: Smartphone },
    { anchor: "ios", label: fa ? "آیفون" : "iPhone", Icon: TabletSmartphone },
    { anchor: "android-tv", label: fa ? "تلویزیون" : "Android TV", Icon: MonitorPlay },
  ];

  useEffect(() => {
    // A host-only session cookie keeps the next visit on the normal HTTP 307 path.
    document.cookie = cookieName + "=1; Path=/; SameSite=Lax; Secure";
  }, [cookieName]);

  useEffect(() => {
    if (!open || paused) return;
    const timer = window.setTimeout(() => {
      if (!document.hidden && remaining === 1) {
        continueToSite(origin);
      } else if (!document.hidden) {
        setRemaining(remaining - 1);
      } else {
        setPaused(true);
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [open, paused, remaining, origin]);

  return <>
    <noscript><a href={origin + "/"}>{fa ? "ورود به نشانی جدید سرونما" : locale === "hi" ? "SarvNema का नया पता खोलें" : "Open the new SarvNema address"}</a></noscript>
    <ResponsiveDialog open={hydrated && open} className={styles.notice} dir={fa ? "rtl" : "ltr"}
      title={fa ? "نشانی جدید سرونما" : locale === "hi" ? "SarvNema का नया पता" : "New SarvNema address"}
      closeLabel={fa ? "بستن و ماندن در این صفحه" : locale === "hi" ? "बंद करें और इसी पेज पर रहें" : "Close and stay on this page"}
      onClose={() => setOpen(false)}>
      <div className={styles.body}>
        <p>{fa ? "برای دسترسی بدون فیلتر، این نشانی را ذخیره کن." : locale === "hi" ? "SarvNema को सीधे खोलने के लिए यह पता सेव करें।" : "Save this address for direct access to SarvNema."}</p>
        <bdi dir="ltr">{new URL(origin).hostname}</bdi>
        <button type="button" className={styles.go} onClick={() => continueToSite(origin)}>
          {fa ? "ورود به نشانی جدید" : locale === "hi" ? "नई साइट पर जाएँ" : "Go to the new site"} <Arrow size={19} aria-hidden />
        </button>
        <div className={styles.timer}>
          <span role="timer">{paused ? (fa ? "انتقال متوقف شد" : locale === "hi" ? "अपने आप आगे जाना रोका गया" : "Redirect paused") :
            (fa ? `انتقال خودکار تا ${remaining.toLocaleString("fa-IR")} ثانیهٔ دیگر` : locale === "hi" ? `${remaining} सेकंड में नया पेज खुलेगा` : `Redirecting in ${remaining}s`)}</span>
          <button type="button" onClick={() => setPaused(!paused)}>
            {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
            {paused ? (fa ? "ادامه" : locale === "hi" ? "जारी रखें" : "Resume") : (fa ? "توقف" : locale === "hi" ? "रोकें" : "Pause")}
          </button>
        </div>
        <h3>{fa ? "نصب اپلیکیشن سرونما" : locale === "hi" ? "SarvNema ऐप पाएँ" : "Get the SarvNema app"}</h3>
        <div className={styles.devices} onFocus={() => setPaused(true)} onPointerDown={() => setPaused(true)}>
          {platforms.map(({ anchor, label, Icon }) =>
            <a key={anchor} href={origin + "/apps#" + anchor} rel="noreferrer">
              <Icon size={22} aria-hidden />{label}
            </a>)}
        </div>
      </div>
    </ResponsiveDialog>
  </>;
}

"use client";

import { RotateCw, SkipForward, SlidersHorizontal } from "lucide-react";
import styles from "./player-recovery.module.css";
import { isDonyayeSerial, isWizardingCenter, playbackFailureText, regionalPlaybackHint } from "@/lib/playback-help";
import type { VodLink } from "@/lib/types";

/** Kept inside the fullscreen element so recovery never needs a page reload. */
export function PlayerRecovery({ fa, source, onRetry, onNext, onChoose, nextLabel, guest = false, code = 2, detail, sourceLabel, audioInterrupted }: {
  fa: boolean;
  source: Partial<VodLink>;
  onRetry: () => void;
  onNext?: () => void;
  onChoose: () => void;
  nextLabel?: string;
  guest?: boolean;
  code?: number;
  detail?: string;
  sourceLabel?: string;
  audioInterrupted?: boolean;
}) {
  const diagnostic = detail?.replace(/https?:\/\/\S+/gi, "[source]").slice(0, 500);
  return <section className={styles.panel} data-player-ui="true" data-player-recovery data-playback-error-code={code} dir={fa ? "rtl" : "ltr"}
    aria-label={fa ? "بازیابی پخش" : "Playback recovery"}>
    <div className={styles.content}>
      <strong role="status">{fa ? "این منبع پخش نشد؛ دوباره امتحان کنیم؟" : "This source did not play. Try again?"}</strong>
      <p>{audioInterrupted
        ? fa ? "صدای ویدئو قطع شد. از همین‌جا دوباره امتحان کن یا نسخهٔ دیگری را انتخاب کن." : "Audio stopped. Retry from here or choose another version."
        : code !== 3 && isWizardingCenter(source) ? regionalPlaybackHint(fa, source) : isDonyayeSerial(source) && code !== 3
        ? fa ? "داخل ایران هستی؟ VPN را خاموش کن یا منبع دیگری را امتحان کن." : "In Iran? Turn off your VPN, or try another source."
        : playbackFailureText(code, fa, source)}</p>
      {sourceLabel && <small className={styles.source} dir="auto">{sourceLabel}</small>}
      <div className={styles.actions}>
        <button type="button" onClick={onRetry}><RotateCw size={17} />{fa ? "تازه‌سازی پخش" : "Reload player"}</button>
        {onNext && <button type="button" onClick={onNext} title={nextLabel}><SkipForward size={17} />{fa ? "منبع بعدی" : "Next source"}</button>}
        {!guest && <button type="button" onClick={onChoose}><SlidersHorizontal size={17} />{fa ? "انتخاب منبع" : "Choose source"}</button>}
      </div>
      {diagnostic && <details className={styles.diagnostic}><summary>{fa ? "جزئیات خطای پخش" : "Playback error details"}</summary><code dir="ltr">{`MediaError ${code}: ${diagnostic}`}</code></details>}
      {guest && <small>{fa ? "تازه‌سازی فقط برای توست؛ تغییر منبع اتاق با میزبان است." : "Reload affects only you. Ask the host to change the room source."}</small>}
    </div>
  </section>;
}

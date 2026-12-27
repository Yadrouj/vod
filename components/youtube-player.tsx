"use client";

import { ChevronDown, Copy, Download, ExternalLink, Play, Radio } from "lucide-react";
import { useId, useRef, useState } from "react";
import { contentRestriction, restrictionMessage } from "@/lib/content-restrictions.mjs";
import type { YouTubeSource } from "@/lib/old-iranian-media";
import type { Locale } from "@/lib/i18n";
import { YouTubeEmbed, type YouTubeState } from "./youtube-embed";
import { useHydrated } from "./use-hydrated";
import { canonicalYouTubeUrl, youtubeDownloadGuide, YOINKS_REPOSITORY, YOINKS_VERSION } from "./youtube-download-guide";
import styles from "./youtube-player.module.css";
import { mirroredImageUrl } from "@/lib/image-url";

function YouTubeDownloadGuidance({ source, title }: { source: YouTubeSource; title: string }) {
  const ready = useHydrated();
  const fieldId = useId();
  const noteId = useId();
  const commandField = useRef<HTMLTextAreaElement>(null);
  const sourceField = useRef<HTMLInputElement>(null);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "manual">("idle");
  const [copyTarget, setCopyTarget] = useState<"command" | "link">("command");
  const guide = youtubeDownloadGuide(source, title);

  if (!guide) return <p className={styles.unavailable}>برای این منبع، دستور دانلود ارائه نمی‌شود؛ شناسهٔ نامعتبر یا وضعیت «در دسترس نیست» قابل استفاده نیست.</p>;
  const command = guide.command;
  const sourceUrl = guide.sourceUrl;

  async function copyText(target: "command" | "link") {
    setCopyTarget(target);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(target === "command" ? command : sourceUrl);
      setCopyStatus("copied");
    } catch {
      const field = target === "command" ? commandField.current : sourceField.current;
      field?.focus(); field?.select();
      setCopyStatus("manual");
    }
  }

  return (
    <details className={styles.guidance} dir="rtl" data-youtube-download-guidance>
      <summary className={styles.downloadCta}>
        <Download size={22} aria-hidden="true" />
        <span><strong>دانلود از YouTube</strong><small>نیازمند ابزار دسکتاپ — دانلود مستقیم در مرورگر نیست</small></span>
        <ChevronDown size={20} className={styles.chevron} aria-hidden="true" />
      </summary>
      <div className={styles.body}>
        <p>راهنمای استفاده از <a href={YOINKS_REPOSITORY} target="_blank" rel="noopener noreferrer">Yoinks {YOINKS_VERSION}</a> برای «{title}». این ابزار تعاملی در ترمینال رایانه اجرا می‌شود؛ سایت فایل ویدیو را دریافت یا ارسال نمی‌کند و موفقیت دانلود تضمین نمی‌شود.</p>
        <p><a href={guide.sourceUrl} target="_blank" rel="noopener noreferrer">ویدیوی اصلی در YouTube</a> · {source.channel} · {source.title}</p>
        <ol>
          <li>فقط ویدیوی خودتان یا محتوایی را که مجوز نگهداری آن را دارید دانلود کنید؛ حقوق صاحب اثر، شرایط مجوز و مقررات پلتفرم را رعایت کنید.</li>
          <li>روی رایانهٔ دسکتاپ، Node.js نسخهٔ ۲۲ یا بالاتر و npm لازم است. معرفی Yoinks حداقل ۱۸ را نوشته، اما وابستگی فعلی Ink به ۲۲ نیاز دارد. دستور زیر ابزار شخص ثالث را دریافت و اجرا می‌کند؛ ممکن است yt-dlp و ffmpeg را هم دریافت کند.</li>
          <li>دستور را در ترمینال اجرا کنید؛ با کلیدهای جهت کیفیت را انتخاب کنید و Enter بزنید. طبق راهنمای Yoinks، فایل در <code dir="ltr">~/Downloads</code> ذخیره می‌شود؛ مرورگر دانلودی را شروع نمی‌کند.</li>
        </ol>
        <label htmlFor={`${fieldId}-source`}>لینک مستقیم همین ویدیو در YouTube</label>
        <div className={styles.commandRow}>
          <input id={`${fieldId}-source`} ref={sourceField} className={styles.sourceInput} value={guide.sourceUrl} readOnly dir="ltr" type="url" onFocus={event => event.currentTarget.select()} />
          <button type="button" disabled={!ready} aria-busy={!ready} className={styles.copyButton} onClick={() => void copyText("link")} aria-label={`کپی لینک یوتیوب ${title}`}><Copy size={16} aria-hidden="true" />کپی لینک</button>
        </div>
        <label htmlFor={fieldId}>دستور مخصوص این ویدیو</label>
        <div className={styles.commandRow}>
          <textarea id={fieldId} ref={commandField} className={styles.command} value={guide.command} readOnly rows={3} dir="ltr" lang="en" spellCheck={false} aria-describedby={noteId} onFocus={event => event.currentTarget.select()} />
          <button type="button" disabled={!ready} aria-busy={!ready} className={styles.copyButton} onClick={() => void copyText("command")} aria-label={`کپی دستور دانلود ${title}`}><Copy size={16} aria-hidden="true" />کپی دستور</button>
        </div>
        <p className={styles.copyStatus} role="status" aria-live="polite" aria-atomic="true">{copyStatus === "copied" ? `${copyTarget === "command" ? "دستور" : "لینک"} کپی شد؛ هیچ برنامه یا دانلودی اجرا نشد.` : copyStatus === "manual" ? `کپی خودکار ممکن نشد؛ ${copyTarget === "command" ? "متن دستور" : "لینک"} انتخاب شده است. آن را دستی کپی کنید.` : "دکمهٔ کپی فقط متن را کپی می‌کند؛ برنامه یا دانلودی اجرا نمی‌شود."}</p>
        <p id={noteId}>Yoinks و سرونما ورود به حساب، تأیید سن، محدودیت منطقه‌ای، پرداخت یا محدودیت حق نشر را دور نمی‌زنند. اگر دسترسی نیازمند تأیید است، به منبع اصلی مراجعه کنید؛ از کوکی یا اطلاعات حساب کاربر برای این راهنما استفاده نمی‌شود.</p>
        <details className={styles.testResult}><summary>وضعیت بررسی ابزار دانلود</summary><p>بررسی ۵ نوامبر ۲۰۲۶: دریافت بستهٔ npm و اجرای راهنمای CLI نسخهٔ ۰٫۳٫۱ موفق بود. دانلود واقعی نمونهٔ مجاز Blender به‌علت عدم اتصال این شبکه به YouTube ناموفق بود؛ هیچ دانلود موفقی تأیید نشده است. اجرای راهنما به‌معنای تأیید دانلود نیست.</p></details>
        <p><a href="https://support.google.com/youtube/answer/2802167?hl=fa" target="_blank" rel="noopener noreferrer">راهنمای رسمی محدودیت سنی YouTube</a> · <a href="https://peach.blender.org/about/" target="_blank" rel="noopener noreferrer">مجوز نمونهٔ آزمایش Blender</a></p>
      </div>
    </details>
  );
}

type PlayerProps = { source: YouTubeSource; alternatives?: YouTubeSource[]; title: string; locale?: Locale };
export function YouTubePlayer(props: PlayerProps) {
  return <FilmPlayer key={props.source.videoId} {...props} />;
}

function FilmPlayer({ source: first, alternatives = [], title, locale = "fa" }: PlayerProps) {
  const ready = useHydrated();
  const sources = [first, ...alternatives.filter(v => v.playbackStatus !== "unavailable" && canonicalYouTubeUrl(v.videoId)
    && !contentRestriction({ title, source: v }))];
  const [selected, setSelected] = useState(0);
  const source = sources[selected] || first;
  const [attempt, setAttempt] = useState(0);
  const [standard, setStandard] = useState(false);
  const [state, setState] = useState<YouTubeState>("starting");
  const t = (fa: string, en: string, hi: string) => locale === "fa" ? fa : locale === "hi" ? hi : en;
  const preparing = t("در حال آماده‌سازی پخش…", "Preparing player…", "प्लेयर तैयार हो रहा है…");
  const start = (index: number, normal: boolean) => {
    setSelected(index);
    setStandard(normal);
    setState("starting");
    setAttempt(n => n + 1);
  };

  if (contentRestriction({ title, source })) {
    return <section className="youtube-player-card" aria-label={title}><h2>{title}</h2><p>{restrictionMessage(locale)}</p></section>;
  }
  const sourceUrl = canonicalYouTubeUrl(source.videoId);
  if (!sourceUrl) return <section className="youtube-player-card" aria-label={title}><h2>{title}</h2><p className={styles.unavailable}>شناسهٔ این ویدیوی YouTube معتبر نیست؛ منبع دیگری را انتخاب کنید.</p></section>;
  const unavailable = source.playbackStatus === "unavailable";
  const issue = unavailable || state === "missing" ? t("این ویدیو در دسترس نیست یا خصوصی است.", "This video is private or unavailable.", "यह वीडियो निजी है या उपलब्ध नहीं है।")
    : state === "restricted" ? t("ناشر پخش در این صفحه را نمی‌پذیرد. فیلم را در یوتیوب باز کنید.", "The publisher disables embedding. Open this film on YouTube.", "प्रकाशक ने यहाँ प्लेबैक बंद किया है। YouTube पर खोलें।")
    : state === "slow" ? t("اگر پخش شروع نشد، دوباره تلاش کنید یا فیلم را در یوتیوب باز کنید.", "If playback hasn’t started, retry or open YouTube.", "अगर वीडियो नहीं चला तो फिर कोशिश करें या YouTube खोलें।")
    : state === "failed" ? t("اتصال به پخش‌کننده برقرار نشد.", "Couldn’t load the player.", "प्लेयर लोड नहीं हो सका।")
    : state === "manual" ? t("برای شروع، پخش را در ویدیو بزنید.", "Press Play inside the video.", "वीडियो में प्ले दबाएँ।") : "";
  const request = "/request?kind=film&q=" + encodeURIComponent(title) + "&source=" + encodeURIComponent(sourceUrl);
  return (
    <section id="youtube-player" className="youtube-player-card" aria-label={title + " YouTube player"}>
      <div className="youtube-player-heading">
        <div>
          <span className="youtube-player-kicker"><Radio size={15} /> <bdi>{source.channel}</bdi></span>
          <h2>{title}</h2>
        </div>
        <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="youtube-source-link">
          <ExternalLink size={15} /> {t("باز کردن در یوتیوب", "Open YouTube", "YouTube खोलें")}
        </a>
      </div>
      {!unavailable && <div className={"youtube-player-stage " + styles.stage}>
        {attempt ? (
          <YouTubeEmbed key={attempt} id={source.videoId} title={title + " — " + source.title} standard={standard} onState={setState} />
        ) : (
          <button type="button" className="youtube-player-poster" disabled={!ready} aria-busy={!ready}
            style={{ backgroundImage: "url(" + JSON.stringify(mirroredImageUrl(source.thumbnailUrl)) + ")" }}
            onClick={() => start(selected, false)} aria-label={ready ? `Play ${title} on YouTube` : preparing}>
            <span className="youtube-play-control" aria-hidden="true"><Play size={30} fill="currentColor" /></span>
            <span className="youtube-poster-copy"><strong>{ready ? t("شروع تماشا", "Watch now", "अभी देखें") : preparing}</strong><small>{source.title}</small></span>
          </button>
        )}
      </div>}
      {issue && <p role="alert" className={styles.issue}>{issue}</p>}
      <div className={styles.recovery}>
        {sources.map((item, index) => index !== selected && item.playbackStatus !== "unavailable" &&
          <button key={item.videoId} disabled={!ready} aria-busy={!ready} onClick={() => start(index, false)}><Play size={15} />{t("نسخهٔ دیگر", "Another upload", "दूसरी कॉपी")} · {item.channel}</button>)}
        {!!attempt && !unavailable && state !== "playing" && state !== "restricted" && state !== "missing" && <>
          <button onClick={() => start(selected, !standard)}>{standard ? t("پخش خصوصی", "Privacy-enhanced player", "निजता वाला प्लेयर") : t("پخش‌کنندهٔ معمولی یوتیوب", "Standard YouTube player", "सामान्य YouTube प्लेयर")}</button>
          {issue && <button onClick={() => start(selected, standard)}>{t("تلاش دوباره", "Retry", "फिर प्रयास करें")}</button>}
        </>}
        {(!attempt || issue) && <a href={request}>{t("درخواست منبع دیگر", "Request another source", "दूसरा स्रोत माँगें")}</a>}
        <a href={"/classics?video=" + source.videoId + "#lookup"}>{t("بررسی آرشیو ایران", "Check archive", "संग्रह देखें")}</a>
      </div>
      <footer className="youtube-player-footer">
        <small>{t("اگر یوتیوب ورود می‌خواهد، فیلم را در برنامهٔ یوتیوب با حساب خود باز کنید.", "If sign-in is required, open the film in your YouTube app.", "अगर साइन इन की ज़रूरत है, तो फ़िल्म YouTube ऐप में खोलें।")}{source.evidenceUrl && <> · <a href={source.evidenceUrl} target="_blank" rel="noopener noreferrer">{t("منبع شناسایی فیلم", "Source", "स्रोत")}</a></>}</small>
      </footer>
      {locale === "fa" && <YouTubeDownloadGuidance key={source.videoId} source={source} title={title} />}
    </section>
  );
}

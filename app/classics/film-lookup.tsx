import Link from "next/link";
import { Download, ExternalLink, Search, Play } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import type { VodCard } from "@/lib/types";
import { classicDownloadFiles, classicVideoId, matchClassicVideo } from "@/lib/classic-downloads";
import styles from "./classic.module.css";

const copy = {
  fa: {
    title:"یافتن نسخهٔ دانلودی با لینک یوتیوب", find:"پیدا کن", download:"دانلود فیلم", play:"پخش",
    note:"لینک فیلم را وارد کنید تا نسخه‌های همان فیلم را در منابع آرشیو پیدا کنیم.",
    invalid:"لینک یک ویدیوی یوتیوب را وارد کنید.", miss:"این ویدیو در آرشیو فیلم‌های ایرانی پیدا نشد.",
    unavailable:"برای این فیلم هنوز فایل مستقیم تأیید نشده است.", request:"درخواست نسخهٔ مستقیم",
    own:"ویدیو را خودتان منتشر کرده‌اید؟", studio:"دانلود از YouTube Studio", guide:"راهنما", example:"نمونه", cow:"گاو",
  },
  en: {
    title:"Find a download by YouTube link", find:"Find film", download:"Download film", play:"Watch",
    note:"Paste a film link to look for a matching copy from the archive’s other sources.",
    invalid:"Enter a single YouTube video link.", miss:"We couldn’t match this video to the Iranian film archive.",
    unavailable:"There is no verified direct file for this film yet.", request:"Request a direct copy",
    own:"Uploaded it yourself?", studio:"Download in YouTube Studio", guide:"Guide", example:"Example", cow:"The Cow",
  },
  hi: {
    title:"YouTube लिंक से डाउनलोड खोजें", find:"फ़िल्म खोजें", download:"फ़िल्म डाउनलोड करें", play:"देखें",
    note:"संग्रह के दूसरे स्रोतों में इसी फ़िल्म को खोजने के लिए उसका लिंक पेस्ट करें।",
    invalid:"एक YouTube वीडियो का लिंक डालें।", miss:"ईरानी फ़िल्म संग्रह में यह वीडियो नहीं मिला।",
    unavailable:"इस फ़िल्म की सीधी फ़ाइल की पुष्टि अभी नहीं हुई है।", request:"सीधी फ़ाइल का अनुरोध करें",
    own:"आपने खुद अपलोड किया है?", studio:"YouTube Studio में डाउनलोड करें", guide:"मदद", example:"उदाहरण", cow:"The Cow",
  },
};

export function DownloadList({ id, locale }: { id:string; locale:Locale }) {
  return classicDownloadFiles(id).map(file =>
    <a key={file.href} href={file.href} className={styles.file} target="_blank" rel="noopener noreferrer" download>
      <Download aria-hidden size={16}/><span><strong>{copy[locale].download}</strong>
      <small dir="ltr">{file.label}</small><small>{file.provider}</small></span>
    </a>);
}

export function FilmLookup({items, locale, video}: { items:VodCard[]; locale:Locale; video?:string }) {
  const text = copy[locale];
  const id = video ? classicVideoId(video) : null;
  const match = id && matchClassicVideo(items,id);
  const title = match ? (locale==="fa" ? match.item.persianTitle || match.item.title : match.item.title) : "";
  const files = match && match.classic?.files.length;
  return <section id="lookup" className={styles.lookup}>
    <form method="get" action="/classics#lookup">
      <label htmlFor="video">{text.title}</label>
      <small>{text.note}</small>
      <div className={styles.formRow}>
        <input id="video" name="video" type="text" dir="ltr" spellCheck={false} inputMode="url" required maxLength={2048}
          key={id || ""} defaultValue={id ? "https://youtu.be/"+id : ""} placeholder="https://youtu.be/…"/>
        <button><Search aria-hidden size={17}/>{text.find}</button>
      </div>
    </form>
    {!video ? <Link href="/classics?video=xKgu1zxVhDI#lookup">{text.example} · {text.cow}</Link> :
      <div className={styles.result} role="status">
        {match ? <>
          <strong dir="auto">{title}</strong>
          {files && match.classic ? <div className={styles.fileRow}><DownloadList id={match.classic.id} locale={locale}/></div> :
            <p>{text.unavailable}</p>}
          <div className={styles.fileRow}>
            {match.classic && <Link href={"/watch/"+match.item.imdbCode}>
              <Play size={15} aria-hidden/>{text.play} · {match.classic.aparat ? "Aparat" : match.classic.archiveId ? "Internet Archive" : classicDownloadFiles(match.classic.id)[0]?.provider}
            </Link>}
            {match.upload && <Link prefetch={false} href={"/watch/"+match.item.imdbCode+
              (match.upload.videoId === id ? "?player=youtube&video="+id : match.classic ? "?player=youtube" : "")}>
              <Play size={15} aria-hidden/>{text.play} · YouTube · <bdi>{match.upload.channel}</bdi>
            </Link>}
            {!files && <Link href={"/request?kind=film&q="+encodeURIComponent(title)}>{text.request}</Link>}
          </div>
        </> : <><p>{id ? text.miss : text.invalid}</p>{id&&<div className={styles.fileRow}>
          <a href={"https://www.youtube.com/watch?v="+id} target="_blank" rel="noopener noreferrer"><ExternalLink size={16}/>YouTube</a>
          <Link href={"/request?kind=film&source="+encodeURIComponent("https://www.youtube.com/watch?v="+id)}>{text.request}</Link>
        </div>}</>}
        {id && !files && <div className={styles.fileRow}>
          <small>{text.own}</small><a href="https://studio.youtube.com/" target="_blank" rel="noopener noreferrer">{text.studio}<ExternalLink size={14}/></a>
          <a href="https://support.google.com/youtube/answer/56100" target="_blank" rel="noopener noreferrer">{text.guide}</a>
        </div>}
      </div>}
  </section>;
}

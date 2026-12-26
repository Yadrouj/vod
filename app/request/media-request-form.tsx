"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Clapperboard, Headphones, LockKeyhole, Send, Tv } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import styles from "./request.module.css";

const types = {
  film: { icon: Clapperboard, en: "Film", hi: "फ़िल्म", fa: "فیلم" },
  series: { icon: Tv, en: "Series", hi: "सीरीज़", fa: "سریال" },
  music: { icon: Headphones, en: "Music", hi: "संगीत", fa: "موسیقی" },
};
type Kind = keyof typeof types;
type Problem = { field?: "title" | "sourceUrl"; message: string };

function validSource(value: string) {
  if (!/^https?:\/\/[^/\\\s]/i.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch { return false; }
}

export function MediaRequestForm({ locale, initialKind, initialTitle, initialSource = "" }: {
  locale: Locale;
  initialKind: Kind;
  initialTitle: string;
  initialSource?:string;
}) {
  const fa = locale === "fa";
  const [kind, setKind] = useState(initialKind);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const [receipt, setReceipt] = useState<{ id: string; title: string }>();
  const [fresh, setFresh] = useState(false);
  const confirmation = useRef<HTMLHeadingElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const sourceInput = useRef<HTMLInputElement>(null);
  const labels = {
    film: fa ? ["نام فیلم", "مثلاً جدایی نادر از سیمین", "سال ساخت، نام کارگردان یا زبان دوبله"] : locale === "hi" ? ["फ़िल्म का नाम", "जैसे लगान", "रिलीज़ का वर्ष, निर्देशक या डबिंग की भाषा"] : ["Film title", "e.g. A Separation", "Release year, director or dubbing language"],
    series: fa ? ["نام سریال", "مثلاً شهرزاد", "فصل، شمارهٔ قسمت یا نام بازیگر"] : locale === "hi" ? ["सीरीज़ का नाम", "जैसे पंचायत", "सीज़न, एपिसोड नंबर या कलाकार का नाम"] : ["Series title", "e.g. Shahrzad", "Season, episode number or cast member"],
    music: fa ? ["نام آهنگ یا آلبوم", "مثلاً مرغ سحر", "نام خواننده، آلبوم یا اجرای خاص"] : locale === "hi" ? ["गाने या ऐल्बम का नाम", "जैसे वंदे मातरम्", "कलाकार, ऐल्बम या किसी ख़ास प्रस्तुति की जानकारी"] : ["Song or album title", "e.g. Morgh-e Sahar", "Artist, album or a specific performance"],
  }[kind];

  useEffect(() => {
    if (receipt) confirmation.current?.focus();
    else if (fresh) titleInput.current?.focus();
  }, [receipt, fresh]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const fields = new FormData(event.currentTarget);
    const title = String(fields.get("title") ?? "").trim();
    const sourceUrl = String(fields.get("sourceUrl") ?? "").trim();
    if (!/[\p{L}\p{N}\p{S}\p{P}]/u.test(title)) {
      setProblem({ field: "title", message: fa ? "نام اثر را وارد کنید." : locale === "hi" ? "नाम लिखें।" : "Enter a title." });
      titleInput.current?.focus();
      return;
    }
    if (sourceUrl && !validSource(sourceUrl)) {
      setProblem({ field: "sourceUrl", message: fa
        ? "نشانی کامل یک صفحهٔ عمومی را با http:// یا https:// وارد کنید."
        : locale === "hi" ? "http:// या https:// से शुरू होने वाला सार्वजनिक लिंक डालें।" : "Enter a public link beginning with http:// or https://." });
      sourceInput.current?.focus();
      return;
    }
    setSending(true);
    setProblem(undefined);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch("/api/media-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(fields), title, sourceUrl }),
        signal: controller.signal,
      });
      if (response.status === 429) {
        setProblem({ message: fa ? "تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید." : locale === "hi" ? "बहुत सारे अनुरोध मिले हैं। थोड़ी देर बाद फिर कोशिश करें।" : "Too many requests. Please wait before trying again." });
        return;
      }
      if (response.status === 400 || response.status === 413) {
        setProblem({ message: fa ? "نام اثر و اطلاعات منبع را بررسی و دوباره ارسال کنید." : locale === "hi" ? "नाम और स्रोत की जानकारी जाँचकर फिर से भेजें।" : "Check the title and source details, then try again." });
        return;
      }
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!data?.ok || typeof data.id !== "string" || !data.id) throw new Error();
      setReceipt({ id: data.id, title });
    } catch {
      setProblem({ message: fa ? "ثبت درخواست تأیید نشد. کمی بعد دوباره تلاش کنید." : locale === "hi" ? "आपके अनुरोध की पुष्टि नहीं हो सकी। थोड़ी देर बाद फिर कोशिश करें।" : "We couldn’t confirm your request. Please try again shortly." });
    } finally {
      window.clearTimeout(timeout);
      setSending(false);
    }
  }

  if (receipt) return (
    <section className={styles.success} aria-labelledby="receipt-heading">
      <CheckCircle2 size={42} strokeWidth={1.5} aria-hidden />
      <h2 id="receipt-heading" ref={confirmation} tabIndex={-1}>{fa ? "درخواست ثبت شد" : locale === "hi" ? "अनुरोध मिल गया" : "Request received"}</h2>
      <p>{fa ? <>تیم سرونما درخواست شما برای «<bdi>{receipt.title}</bdi>» را بررسی می‌کند.</>
        : locale === "hi" ? <>SarvNema की टीम “<bdi>{receipt.title}</bdi>” के लिए आपके अनुरोध की समीक्षा करेगी।</> : <>The SarvNema team will review your request for “<bdi>{receipt.title}</bdi>”.</>}</p>
      <div className={styles.reference}>
        <span>{fa ? "شمارهٔ درخواست" : locale === "hi" ? "अनुरोध संख्या" : "Request number"}</span>
        <code dir="ltr">{receipt.id}</code>
      </div>
      <button className={styles.action} onClick={() => { setFresh(true); setReceipt(undefined); }}>
        {fa ? "ثبت درخواست دیگر" : locale === "hi" ? "एक और अनुरोध करें" : "Make another request"}
      </button>
    </section>
  );

  const optional = fa ? "اختیاری" : locale === "hi" ? "वैकल्पिक" : "optional";
  return (
    <form method="post" action="/api/media-requests" className={styles.form} onSubmit={submit}
      onInput={() => setProblem(undefined)} noValidate aria-busy={sending}>
      <fieldset className={styles.choices} disabled={sending}>
        <legend>{fa ? "دنبال چه می‌گردید؟" : locale === "hi" ? "आप क्या खोज रहे हैं?" : "What are you looking for?"}</legend>
        <div>
          {(Object.keys(types) as Kind[]).map(value => {
            const Icon = types[value].icon;
            return <label key={value}>
              <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} />
              <span><Icon size={17} aria-hidden />{types[value][locale]}</span>
            </label>;
          })}
        </div>
      </fieldset>
      <label className={styles.field}>
        <span>{labels[0]}</span>
        <input name="title" ref={titleInput} dir="auto" autoComplete="off" defaultValue={fresh ? "" : initialTitle}
          required readOnly={sending} maxLength={160} placeholder={labels[1]}
          aria-invalid={problem?.field === "title"} aria-describedby={problem?.field === "title" ? "request-error" : undefined} />
      </label>
      <label className={styles.field}>
        <span>{fa ? "کجا پخش می‌شود؟" : locale === "hi" ? "यह कहाँ उपलब्ध है?" : "Where is it available?"} <small>{optional}</small></span>
        <input name="location" dir="auto" readOnly={sending} maxLength={180} autoComplete="off"
          placeholder={fa ? "نام سایت، پلتفرم یا کشور پخش" : locale === "hi" ? "वेबसाइट, स्ट्रीमिंग सेवा या देश" : "Website, streaming service or country"} />
      </label>
      <label className={styles.field}>
        <span>{fa ? "لینک صفحهٔ اثر" : locale === "hi" ? "शीर्षक का लिंक" : "Link to the title"} <small>{optional}</small></span>
        <input type="url" name="sourceUrl" dir="ltr" ref={sourceInput} readOnly={sending} maxLength={600} autoComplete="off" defaultValue={!fresh&&validSource(initialSource)?initialSource:""}
          autoCapitalize="none" spellCheck={false} placeholder="https://…"
          aria-invalid={problem?.field === "sourceUrl"} aria-describedby={problem?.field === "sourceUrl" ? "request-error" : undefined} />
      </label>
      <label className={styles.field}>
        <span>{fa ? "توضیحات" : locale === "hi" ? "अतिरिक्त जानकारी" : "Details"} <small>{optional}</small></span>
        <textarea name="details" dir="auto" readOnly={sending} maxLength={600} rows={2} placeholder={labels[2]} />
      </label>
      <input name="website" hidden tabIndex={-1} autoComplete="off" />
      {problem && <p className={styles.error} role="alert" id="request-error">{problem.message}</p>}
      <button className={styles.action} type="submit" disabled={sending}>
        <Send size={17} aria-hidden />
        {sending ? (fa ? "در حال ارسال…" : locale === "hi" ? "भेज रहे हैं…" : "Sending…") : (fa ? "ارسال درخواست" : locale === "hi" ? "अनुरोध भेजें" : "Send request")}
      </button>
      <p className={styles.note}><LockKeyhole size={14} aria-hidden />
        {fa ? "درخواست شما خصوصی است. اطلاعات شخصی یا لینک خصوصی نفرستید." : locale === "hi" ? "आपका अनुरोध निजी है। व्यक्तिगत जानकारी या निजी लिंक साझा न करें।" : "Your request is private. Leave out personal information and private links."}
      </p>
    </form>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, FileUp, LoaderCircle, Send, ShieldCheck } from "lucide-react";
import type { ArchiveTorrent } from "@/lib/archive-torrents";
import type { Locale } from "@/lib/i18n";
import { validateDirectoryFile } from "@/lib/torrent-directory";
import type { ImportedTorrent } from "@/lib/torrent-links";
import { ResponsiveDialog } from "./responsive-dialog";
import styles from "./torrent-telegram.module.css";

type Props = { entry?: ArchiveTorrent | ImportedTorrent; locale: Locale; directUrl?: string };
type Config = { botUsername: string | null; partBytes: number; maxBytes: number };
type Inspection = { ticket: string; files: { index: number; name: string; size: number }[] };
type Auth = string | Record<string, unknown>;
type Job = {
  job: string; state: "queued" | "downloading" | "uploading" | "sent" | "failed" | "cancelled";
  received: number; total: number; parts: number; sent: number; error?: string;
};
const endpoint = "/api/torrents/telegram";
const officialBot = "Sarvnema_bot";
const storage = "sarvnema.torrent.telegram.job";
const maxMetadata = 4 * 1024 * 1024;
const copy = {
  open: ["تلگرام", "Telegram", "Telegram"],
  title: ["ارسال به تلگرام", "Send to Telegram", "Telegram पर भेजें"],
  close: ["بستن", "Close", "बंद करें"],
  check: ["در حال بررسی…", "Checking…", "जाँच जारी है…"],
  choose: ["انتخاب فایل تورنت", "Choose .torrent", ".torrent फ़ाइल चुनें"],
  chooseFile: ["فایل مورد نظر", "Choose a file", "फ़ाइल चुनें"],
  prompt: ["فایل ‎.torrent را از منبع بگیرید و اینجا انتخاب کنید.", "Save the .torrent file from the source, then choose it here.", "स्रोत से .torrent फ़ाइल सेव करके यहाँ चुनें।"],
  privacy: ["فایل را در گفتگوی خصوصی با ربات دریافت می‌کنید. پس از ارسال، نسخهٔ سرور پاک می‌شود.", "Get the file in your private bot chat. The server deletes its copy after delivery.", "फ़ाइल आपको बॉट की निजी चैट में मिलेगी। भेजने के बाद सर्वर अपनी कॉपी हटा देगा।"],
  limitLabel: ["حداکثر حجم فایل", "File limit", "फ़ाइल की सीमा"],
  partLabel: ["حجم هر بخش", "Part size", "हर भाग की सीमा"],
  join: ["فایل در چند بخش شماره‌دار ارسال می‌شود. همه را در یک پوشه ذخیره و با 7-Zip به هم متصل کنید.", "The file arrives in numbered parts. Save them in one folder and join them with 7-Zip.", "फ़ाइल क्रमांकित भागों में मिलेगी। सभी भाग एक फ़ोल्डर में सेव करके 7-Zip से जोड़ें।"],
  loginLabel: ["برای دریافت فایل، وارد تلگرام شوید و اجازهٔ ارسال پیام بدهید.", "Sign in to Telegram and allow the bot to message you.", "Telegram में लॉग इन करें और बॉट को मैसेज भेजने की अनुमति दें।"],
  miniApp: ["اگر ورود در مرورگر ممکن نیست، از منوی ربات ‎@Sarvnema_bot در تلگرام «تورنت» را انتخاب کنید.", "If web sign-in is unavailable, open the @Sarvnema_bot menu in Telegram and choose Torrents (تورنت).", "वेब पर लॉग इन नहीं हो रहा है तो Telegram में @Sarvnema_bot के मेन्यू से टॉरेंट (تورنت) चुनें।"],
  connected: ["تلگرام متصل است", "Telegram connected", "Telegram जुड़ गया"],
  consent: ["اجازهٔ دانلود این فایل و ارسال آن به تلگرامم را دارم.", "I have permission to download this file and send it to my Telegram.", "मुझे यह फ़ाइल डाउनलोड करके अपने Telegram पर भेजने की अनुमति है।"],
  start: ["دانلود و ارسال به تلگرام", "Download and send to Telegram", "डाउनलोड करके Telegram पर भेजें"],
  cancel: ["لغو دانلود", "Cancel download", "डाउनलोड रद्द करें"],
  retry: ["تلاش دوباره", "Try again", "फिर कोशिश करें"],
  bot: ["گفتگو با ربات", "Open bot chat", "बॉट की चैट खोलें"],
  background: ["با بستن این پنجره انتقال ادامه دارد. برای دیدن وضعیت، دوباره تلگرام را انتخاب کنید.", "You can close this window. Select Telegram again to check the transfer.", "यह विंडो बंद कर सकते हैं। प्रगति देखने के लिए दोबारा Telegram चुनें।"],
  queued: ["در صف دانلود", "Queued", "कतार में"],
  downloading: ["در حال دانلود", "Downloading", "डाउनलोड जारी है"],
  uploading: ["در حال ارسال به تلگرام", "Sending to Telegram", "Telegram पर भेज रहे हैं"],
  sent: ["به تلگرام ارسال شد", "Sent to Telegram", "Telegram पर भेज दिया गया"],
  failed: ["انتقال ناموفق بود", "Transfer failed", "ट्रांसफ़र पूरा नहीं हुआ"],
  cancelled: ["دانلود لغو شد", "Download cancelled", "डाउनलोड रद्द हुआ"],
  parts: ["بخش‌های ارسال‌شده", "Parts sent", "भेजे गए भाग"],
  invalid: ["یک فایل ‎.torrent معتبر تا ۴ مگابایت انتخاب کنید.", "Choose a valid .torrent file up to 4 MiB.", "4 MiB तक की मान्य .torrent फ़ाइल चुनें।"],
  expired: ["مهلت این درخواست تمام شد. دوباره فایل را انتخاب کنید.", "This request expired. Choose the file again.", "अनुरोध की अवधि समाप्त हुई। फ़ाइल फिर से चुनें।"],
  login: ["ورود به تلگرام انجام نشد. دوباره وارد شوید.", "Telegram sign-in failed. Please sign in again.", "Telegram में दोबारा लॉग इन करें।"],
  busy: ["صف پر است. کمی بعد دوباره تلاش کنید.", "The queue is full. Try again shortly.", "कतार भरी है। थोड़ी देर बाद कोशिश करें।"],
  too_large: ["حجم فایل از حد مجاز بیشتر است.", "The file exceeds the size limit.", "फ़ाइल तय सीमा से बड़ी है।"],
  upload_failed: ["ارسال ناموفق بود. ربات را در تلگرام باز کنید و «شروع» را بزنید.", "Delivery failed. Open the bot in Telegram and tap Start.", "फ़ाइल नहीं भेजी जा सकी। Telegram में बॉट खोलकर Start दबाएँ।"],
  unknown: ["وضعیت این انتقال در دسترس نیست.", "Transfer status is no longer available.", "इस ट्रांसफ़र की जानकारी अब उपलब्ध नहीं है।"],
  no_peers: ["هیچ همتایی برای دانلود در دسترس نبود.", "No peers were available for the download.", "डाउनलोड के लिए कोई पीयर नहीं मिला।"],
  cleanup: ["پاک شدن فایل از سرور تأیید نشد.", "Server cleanup could not be confirmed.", "सर्वर से फ़ाइल हटने की पुष्टि नहीं हुई।"],
  limit: ["تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید.", "Too many requests. Try again later.", "बहुत सारे अनुरोध हैं। कुछ समय बाद कोशिश करें।"],
  unavailable: ["ارسال به تلگرام فعلاً در دسترس نیست.", "Telegram delivery is temporarily unavailable.", "अभी Telegram पर फ़ाइल नहीं भेज सकते।"],
};
type Key = keyof typeof copy;
const text = (locale: Locale, key: Key) => copy[key][locale === "fa" ? 0 : locale === "hi" ? 2 : 1];
const errorKey = (error: unknown): Key =>
  typeof error === "string" && Object.hasOwn(copy, error) ? error as Key : "unavailable";
function size(bytes: number) {
  const i = bytes >= 2 ** 30 ? 3 : bytes >= 2 ** 20 ? 2 : bytes >= 1024 ? 1 : 0;
  return Number((bytes / 1024 ** i).toFixed(2)) + " " + ["B", "KiB", "MiB", "GiB"][i];
}

async function request<T>(body?: object, signal?: AbortSignal): Promise<T> {
  const file = body instanceof File;
  const response = await fetch(endpoint, {
    cache: "no-store", method: body ? "POST" : "GET",
    headers: body ? { "content-type": file ? "application/x-bittorrent" : "application/json" } : {},
    body: file ? body : JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(35000)]) : AbortSignal.timeout(35000),
  });
  if (response.status === 429) throw "limit";
  const data = await response.json();
  if (!response.ok || (data.error && !data.job)) throw errorKey(data.error);
  return data;
}

async function inspectSource(entry: NonNullable<Props["entry"]>, directUrl: string | undefined, signal: AbortSignal) {
  if (!("kind" in entry)) {
    if (entry.id.startsWith("dir-")) throw "prompt";
    return request<Inspection>({ action: "inspect", item: entry.id }, signal);
  }
  let url = directUrl || entry.directUrl || (entry.kind === "file" ? entry.url : "");
  if (!url && entry.kind === "ext") {
    try {
      const response = await fetch("/api/torrents/ext-file?" + new URLSearchParams({ item: entry.url }), {
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      });
      const data = await response.json();
      if (response.ok && data.status === "available") url = data.url;
    } catch { /* Offer the local file picker below. */ }
  }
  if (!validateDirectoryFile(url) || new URL(url).origin !== "https://ext.to") throw "prompt";
  return request<Inspection>({ action: "inspect", url }, signal);
}

function Login({ bot, locale, onAuth }: { bot: string; locale: Locale; onAuth: (auth: Auth) => void }) {
  const target = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const host = target.current;
    if (!host) return;
    const telegram = window as Window & { torrentLogin?: (user: Auth) => void };
    telegram.torrentLogin = onAuth;
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.dataset.telegramLogin = bot;
    script.dataset.size = "large";
    script.dataset.userpic = "false";
    script.dataset.requestAccess = "write";
    script.dataset.onauth = "torrentLogin(user)";
    script.onerror = () => setFailed(true);
    // Let a Strict Mode remount finish before loading the external widget.
    const timer = setTimeout(() => host.replaceChildren(script), 0);
    return () => {
      clearTimeout(timer);
      if (telegram.torrentLogin === onAuth) delete telegram.torrentLogin;
      host.replaceChildren();
    };
  }, [bot, onAuth]);
  return <div className={styles.signin}>
    <span>{text(locale, "loginLabel")}</span>
    <div ref={target} />
    {failed && <p role="alert">{text(locale, "login")}</p>}
    <p>{text(locale, "miniApp")}</p>
  </div>;
}

function savedJob() {
  try { return sessionStorage.getItem(storage) || ""; } catch { return ""; }
}
function remember(job?: Job) {
  try {
    if (job && ["queued", "downloading", "uploading"].includes(job.state)) sessionStorage.setItem(storage, job.job);
    else sessionStorage.removeItem(storage);
  } catch { /* Polling still works with the panel open. */ }
}

export function TorrentTelegram(props: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={styles.open} aria-haspopup="dialog" data-torrent-telegram
      onClick={() => setOpen(true)}>
      <Send size={16} aria-hidden />{text(props.locale, props.entry ? "open" : "title")}
    </button>
    {open && <Transfer {...props} close={() => setOpen(false)} />}
  </>;
}

function Transfer({ locale, entry: source, directUrl: link, close }: Props & { close: () => void }) {
  const t = (key: Key) => text(locale, key);
  // A background search refresh must not replace the file a user is confirming.
  const [{ entry, directUrl }] = useState({ entry: source, directUrl: link });
  const [config, setConfig] = useState<Config>();
  const [inspection, setInspection] = useState<Inspection>();
  const [index, setIndex] = useState(-1);
  const [auth, setAuth] = useState<Auth | undefined>(() =>
    (window as Window & { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData);
  const [authorized, setAuthorized] = useState(false);
  const [error, setError] = useState<Key>();
  const [pending, setPending] = useState<"inspect" | "start" | "cancel" | null>("inspect");
  const [job, setJob] = useState<Job>();
  const [revision, setRevision] = useState(0);
  const [resume, setResume] = useState(savedJob);
  const selected = inspection?.files.find(file => file.index === index);
  const canCancel = job?.state === "queued" || job?.state === "downloading";
  const running = canCancel || job?.state === "uploading";
  const bot = config?.botUsername;
  const canStart = !!(config?.botUsername && auth && selected && selected.size > 0 && selected.size <= config.maxBytes && authorized && !pending);

  function showFiles(next: Inspection, cap: number) {
    if (!next.ticket || !next.files.length) throw "invalid";
    const eligible = next.files.filter(file => file.size > 0 && file.size <= cap);
    setInspection(next);
    setIndex(eligible.sort((a, b) => b.size - a.size)[0]?.index ?? -1);
    if (!eligible.length) throw "too_large";
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    (async () => {
      const config = await request<Config>(undefined, signal);
      if (signal.aborted) return;
      if (config.botUsername?.toLowerCase() !== officialBot.toLowerCase()) config.botUsername = null;
      setConfig(config);
      if (resume) {
        const job = await request<Job>({ action: "status", job: resume }, signal);
        if (!signal.aborted) { remember(job); setJob(job); }
      } else if (config.botUsername && entry) {
        const files = await inspectSource(entry, directUrl, signal);
        if (!signal.aborted) showFiles(files, config.maxBytes);
      }
    })().catch(error => {
      if (signal.aborted) return;
      if (resume && (error === "unknown" || error === "expired")) { remember(); setResume(""); }
      setError(errorKey(error));
    }).finally(() => { if (!signal.aborted) setPending(null); });
    return () => controller.abort();
  }, [entry, directUrl, resume, revision]);

  useEffect(() => {
    if (!job || !running || pending) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    async function poll(id: string) {
      try {
        const next = await request<Job>({ action: "status", job: id }, signal);
        if (!signal.aborted) { remember(next); setJob(next); setError(undefined); }
      } catch (error) {
        if (signal.aborted) return;
        setError(errorKey(error));
        if (error === "unknown" || error === "expired") {
          remember(); setJob(undefined); setResume("");
        } else timer = setTimeout(() => poll(id), error === "limit" ? 60000 : 5000);
      }
    }
    timer = setTimeout(() => poll(job.job), 4000);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [job, running, pending]);

  async function upload(file: File) {
    if (!config || pending) return;
    setInspection(undefined); setAuthorized(false); setError(undefined); setPending("inspect");
    try {
      if (!file.size || file.size > maxMetadata || !/\.torrent$/i.test(file.name)) throw "invalid";
      showFiles(await request<Inspection>(file), config.maxBytes);
    } catch (error) { setError(errorKey(error)); }
    finally { setPending(null); }
  }

  async function submit(action: "start" | "cancel") {
    if (pending || (action === "start" ? !canStart : !canCancel)) return;
    setPending(action); setError(undefined);
    try {
      const next = await request<Job>(action === "start"
        ? { action, ticket: inspection?.ticket, index, auth, authorized: true }
        : { action, job: job?.job });
      remember(next); setJob(next); setInspection(undefined); setAuth(undefined);
    } catch (error) {
      if (error === "login") setAuth(undefined);
      if (error === "expired") setInspection(undefined);
      setError(errorKey(error));
    } finally { setPending(null); }
  }

  const showPicker = bot && !job && !resume;
  return <ResponsiveDialog open title={t("title")} dir={locale === "fa" ? "rtl" : "ltr"}
    className={styles.dialog} closeLabel={t("close")} onClose={close}
    footer={showPicker && selected && <button type="button" data-telegram-start disabled={!canStart} onClick={() => submit("start")}>
      <Send size={18} aria-hidden />{pending === "start" ? t("check") : t("start")}
    </button>}>
    <div className={styles.body}>
      {pending === "inspect" && <div role="status" className={styles.message}><LoaderCircle className={styles.spin} size={19} aria-hidden />{t("check")}</div>}
      {error && <p role="alert">{t(error)}</p>}
      {!pending && !job && (!bot || resume) && <>
        {!error && <p role="status">{t("unavailable")}</p>}
        <button type="button" onClick={() => { setError(undefined); setPending("inspect"); setRevision(n => n + 1); }}>{t("retry")}</button>
      </>}
      {showPicker && config && <>
        <p>{t("privacy")}</p>
        <div className={styles.caps}>
          <div>{t("limitLabel")} <bdi dir="ltr">{size(config.maxBytes)}</bdi></div>
          <div>{t("partLabel")} <bdi dir="ltr">{size(config.partBytes)}</bdi></div>
        </div>
        <label className={styles.picker}>
          <FileUp size={19} aria-hidden />{t("choose")} <bdi dir="ltr">4 MiB</bdi>
          <input type="file" accept=".torrent,application/x-bittorrent" disabled={!!pending}
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }} />
        </label>
        {inspection && <label className={styles.files}>{t("chooseFile")}
          <select dir="auto" value={index} disabled={!!pending} onChange={event => { setIndex(Number(event.target.value)); setAuthorized(false); }}>
            {inspection.files.map(file => <option key={file.index} value={file.index} disabled={file.size <= 0 || file.size > config.maxBytes}>
              {file.name} · {size(file.size)}
            </option>)}
          </select>
          {selected && <bdi dir="auto">{selected.name} · {size(selected.size)}</bdi>}
        </label>}
        {selected && <>
          {selected.size > config.partBytes && <p>{t("join")}</p>}
          {auth ? <div className={styles.message}><ShieldCheck size={19} aria-hidden />{t("connected")}</div>
            : <Login locale={locale} bot={bot} onAuth={setAuth} />}
          <label className={styles.consent}>
            <input type="checkbox" checked={authorized} disabled={!!pending} onChange={event => setAuthorized(event.target.checked)} />
            {t("consent")}
          </label>
        </>}
      </>}
      {job && <div className={styles.status} role="status" data-telegram-state={job.state}>
        <strong className={styles.message}>
          {running && <LoaderCircle className={styles.spin} aria-hidden size={19} />}
          {job.state === "sent" && <CheckCircle2 aria-hidden size={20} />}{t(job.state)}
        </strong>
        {running && <progress aria-label={t(job.state)}
          value={job.state === "uploading" ? job.sent : job.received} max={Math.max(1, job.state === "uploading" ? job.parts : job.total)} />}
        <span><bdi dir="ltr">{size(job.received)} / {size(job.total)}</bdi></span>
        {!!job.parts && <span>{t("parts")} <bdi dir="ltr">{job.sent} / {job.parts}</bdi></span>}
        {job.parts > 1 && <p>{t("join")}</p>}
        {job.error && <p role="alert">{t(errorKey(job.error))}</p>}
      </div>}
      {running && <p>{t("background")}</p>}
      {canCancel && <button type="button" disabled={!!pending} data-telegram-cancel onClick={() => submit("cancel")}>{t("cancel")}</button>}
      {bot && (job || selected) && <a className={styles.chat} href={"https://t.me/" + officialBot} target="_blank" rel="noopener noreferrer">
        <Send size={17} aria-hidden /> {t("bot")} <bdi dir="ltr">@{bot}</bdi>
      </a>}
    </div>
  </ResponsiveDialog>;
}

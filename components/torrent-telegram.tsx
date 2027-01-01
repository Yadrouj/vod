"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CheckCircle2, Copy, FileUp, KeyRound, LoaderCircle, Send, ShieldCheck } from "lucide-react";
import type { ArchiveTorrent } from "@/lib/archive-torrents";
import type { Locale } from "@/lib/i18n";
import { validateDirectoryFile } from "@/lib/torrent-directory";
import { parseTorrentLink, type ImportedTorrent } from "@/lib/torrent-links";
import { ResponsiveDialog } from "./responsive-dialog";
import { useHydrated } from "./use-hydrated";
import styles from "./torrent-telegram.module.css";

type Props = { entry?: ArchiveTorrent | ImportedTorrent; locale: Locale; directUrl?: string; pairing?: boolean };
type Config = { botUsername: string | null; partBytes: number; maxBytes: number };
type Inspection = { ticket: string; files: { index: number; name: string; size: number }[] };
type Pair = { code: string; expiresAt: number };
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
  preparing: ["در حال آماده‌سازی تلگرام…", "Preparing Telegram…", "Telegram तैयार हो रहा है…"],
  close: ["بستن", "Close", "बंद करें"],
  check: ["در حال بررسی…", "Checking…", "जाँच जारी है…"],
  choose: ["انتخاب فایل تورنت", "Choose .torrent", ".torrent फ़ाइल चुनें"],
  chooseFile: ["فایل مورد نظر", "Choose a file", "फ़ाइल चुनें"],
  magnet: ["لینک مگنت عمومی", "Public magnet link", "सार्वजनिक मैग्नेट लिंक"],
  lookup: ["نمایش فایل‌ها", "List files", "फ़ाइलें देखें"],
  lookupHint: ["برای دیدن فهرست، شناسهٔ تورنت با ردیاب‌های عمومی به اشتراک گذاشته می‌شود. دانلود پس از تأیید تو شروع می‌شود.", "Listing files shares the torrent hash with public trackers. Download starts after confirmation.", "फ़ाइलें देखने के लिए टॉरेंट हैश सार्वजनिक ट्रैकर से साझा होगा। डाउनलोड पुष्टि के बाद शुरू होगा।"],
  no_metadata: ["فهرست فایل‌ها پیدا نشد. فایل ‎.torrent را انتخاب کن یا بعداً امتحان کن.", "No metadata from peers. Choose the .torrent file or try again later.", "पीयर से जानकारी नहीं मिली। .torrent फ़ाइल चुनें या बाद में कोशिश करें।"],
  invalidMagnet: ["لینک مگنت عمومی با شناسهٔ btih وارد کن.", "Use a public magnet with a btih hash.", "btih हैश वाला सार्वजनिक मैग्नेट इस्तेमाल करें।"],
  prompt: ["فایل ‎.torrent را از منبع بگیرید و اینجا انتخاب کنید.", "Save the .torrent file from the source, then choose it here.", "स्रोत से .torrent फ़ाइल सेव करके यहाँ चुनें।"],
  privacy: ["فایل را در گفتگوی خصوصی با ربات دریافت می‌کنید. پس از ارسال، نسخهٔ سرور پاک می‌شود.", "Get the file in your private bot chat. The server deletes its copy after delivery.", "फ़ाइल आपको बॉट की निजी चैट में मिलेगी। भेजने के बाद सर्वर अपनी कॉपी हटा देगा।"],
  limitLabel: ["حداکثر حجم فایل", "File limit", "फ़ाइल की सीमा"],
  partLabel: ["حجم هر بخش", "Part size", "हर भाग की सीमा"],
  join: ["فایل در چند بخش شماره‌دار ارسال می‌شود. همه را در یک پوشه ذخیره و با 7-Zip به هم متصل کنید.", "The file arrives in numbered parts. Save them in one folder and join them with 7-Zip.", "फ़ाइल क्रमांकित भागों में मिलेगी। सभी भाग एक फ़ोल्डर में सेव करके 7-Zip से जोड़ें।"],
  loginLabel: ["برای دریافت فایل، وارد تلگرام شوید و اجازهٔ ارسال پیام بدهید.", "Sign in to Telegram and allow the bot to message you.", "Telegram में लॉग इन करें और बॉट को मैसेज भेजने की अनुमति दें।"],
  pair: ["دریافت کد انتقال به تلگرام", "Get a Telegram transfer code", "Telegram ट्रांसफ़र कोड लें"],
  enterCode: ["وارد کردن کد انتقال", "Enter transfer code", "ट्रांसफ़र कोड डालें"],
  oneTime: ["کد یک‌بارمصرف", "One-time code", "एक बार इस्तेमाल का कोड"],
  copyCode: ["کپی کد", "Copy code", "कोड कॉपी करें"],
  copied: ["کد کپی شد", "Code copied", "कोड कॉपी हो गया"],
  manualCopy: ["کد را انتخاب و کپی کنید.", "Select and copy the code.", "कोड चुनकर कॉपी करें।"],
  expiry: ["معتبر تا", "Valid until", "इस समय तक मान्य"],
  pairHelp: ["از منوی ربات، اپ سرونما را باز کنید و «وارد کردن کد انتقال» را بزنید. این کد را در چت نفرستید.", "Open SarvNema from the bot menu. Tap Enter transfer code (وارد کردن کد انتقال). Never send this code in chat.", "बॉट मेन्यू में SarvNema खोलें और ट्रांसफ़र कोड डालें (وارد کردن کد انتقال) चुनें। कोड चैट में न भेजें।"],
  widgetBlocked: ["اگر دکمهٔ ورود نمایش داده نمی‌شود، کد انتقال بگیرید.", "If sign-in is unavailable, use a transfer code.", "लॉग इन नहीं हो पा रहा तो ट्रांसफ़र कोड लें।"],
  codeError: ["کد نامعتبر یا منقضی شده است. از سایت کد تازه بگیرید.", "Invalid or expired code. Get a new one on the website.", "कोड गलत है या उसकी अवधि खत्म हो गई। वेबसाइट से नया कोड लें।"],
  needApp: ["این بخش را از منوی ربات در تلگرام باز کنید. اگر داخل تلگرام هستید، تا اتصال برنامه صبر کنید.", "Open this page from the bot menu in Telegram. If you’re already there, wait for Telegram to connect.", "Telegram में बॉट मेन्यू से यह पेज खोलें। अगर आप वहीं हैं तो कनेक्ट होने तक इंतज़ार करें।"],
  codeHint: ["کد را از بخش «ارسال به تلگرام» در سایت سرونما بگیرید. قبل از تأیید، نام و حجم فایل را بررسی کنید.", "Get a code from Send to Telegram on SarvNema. Check the file name and size before confirming.", "SarvNema पर Telegram पर भेजें से कोड लें। पुष्टि से पहले फ़ाइल का नाम और आकार जाँचें।"],
  preview: ["بررسی فایل", "Preview file", "फ़ाइल देखें"],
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

function subscribeMiniApp(ready: () => void) {
  window.addEventListener("sarvnema:telegram-ready", ready);
  return () => window.removeEventListener("sarvnema:telegram-ready", ready);
}

function miniAppData() {
  return (window as Window & { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData || undefined;
}

function normalizedCode(value: string) {
  return value.toUpperCase().replace(/[\s-]/g, "")
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x0966));
}

// Keep the one-time code in this panel only. Changing the selected file
// remounts it, so the previous file's code can never appear beside a new name.
function TransferCode({ locale, ticket, index, bot, onAuth }: {
  locale: Locale; ticket: string; index: number; bot: string; onAuth: (auth: Auth) => void;
}) {
  const t = (key: Key) => text(locale, key);
  const [pair, setPair] = useState<Pair>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Key>();
  const [copied, setCopied] = useState<Key>();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!pair) return;
    const timer = setTimeout(() => { setPair(undefined); setError("codeError"); }, pair.expiresAt - Date.now());
    return () => clearTimeout(timer);
  }, [pair]);
  async function create() {
    if (busy) return;
    setBusy(true); setError(undefined); setCopied(undefined);
    try {
      const next = await request<Pair>({ action: "pair", ticket, index });
      setPair(next);
    } catch (error) { setError(errorKey(error)); }
    finally { setBusy(false); }
  }
  async function copyCode() {
    if (!pair) return;
    try { await navigator.clipboard.writeText(pair.code); setCopied("copied"); }
    catch { field.current?.select(); setCopied("manualCopy"); }
  }
  return <div className={styles.pairing}>
    {pair ? <>
      <div className={styles.codeRow}>
        <input ref={field} dir="ltr" data-transfer-code readOnly aria-label={t("oneTime")}
          value={pair.code} onFocus={event => event.target.select()} />
        <button type="button" onClick={copyCode}><Copy size={16} aria-hidden />{t("copyCode")}</button>
      </div>
      <small role="status">{copied && t(copied) + " · "}{t("expiry")} <bdi>{new Date(pair.expiresAt).toLocaleTimeString(locale, {hour:"2-digit", minute:"2-digit"})}</bdi></small>
      <p>{t("pairHelp")}</p>
      <a className={styles.chat} href={"https://t.me/" + officialBot} target="_blank" rel="noopener noreferrer">
        <Send size={17} aria-hidden />{t("bot")} <bdi dir="ltr">@{officialBot}</bdi>
      </a>
    </> : <button type="button" data-telegram-pair disabled={busy} onClick={create}>
      {busy ? <LoaderCircle size={17} className={styles.spin} aria-hidden /> : <KeyRound size={17} aria-hidden />}{t("pair")}
    </button>}
    {error && <p role="alert">{t(error)}</p>}
    {!pair && <Login locale={locale} bot={bot} onAuth={onAuth} />}
  </div>;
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
    {failed && <p role="status">{text(locale, "widgetBlocked")}</p>}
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
  const ready = useHydrated();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={styles.open} aria-haspopup="dialog" data-torrent-telegram data-telegram-receive={props.pairing || undefined}
      disabled={!ready} aria-busy={!ready} aria-label={ready ? undefined : text(props.locale, "preparing")}
      onClick={() => setOpen(true)}>
      {!ready ? <LoaderCircle size={16} className={styles.spin} aria-hidden /> :
        props.pairing ? <KeyRound size={18} aria-hidden /> : <Send size={16} aria-hidden />}
      {text(props.locale, props.pairing ? "enterCode" : props.entry ? "open" : "title")}
    </button>
    {!ready && !props.entry && <a className={styles.fallback} href={"https://t.me/" + officialBot}
      target="_blank" rel="noopener noreferrer">{text(props.locale, "bot")} ↗</a>}
    {open && <Transfer {...props} close={() => setOpen(false)} />}
  </>;
}

function Transfer({ locale, entry: source, directUrl: link, pairing, close }: Props & { close: () => void }) {
  const t = (key: Key) => text(locale, key);
  // A background search refresh must not replace the file a user is confirming.
  const [{ entry, directUrl }] = useState({ entry: source, directUrl: link });
  const [config, setConfig] = useState<Config>();
  const [magnet, setMagnet] = useState(entry && "kind" in entry && entry.kind === "magnet" ? entry.url : "");
  const lookup = useRef<AbortController | null>(null);
  useEffect(() => () => lookup.current?.abort(), []);
  const [inspection, setInspection] = useState<Inspection>();
  const [index, setIndex] = useState(-1);
  const miniAuth = useSyncExternalStore(subscribeMiniApp, miniAppData, () => undefined);
  const [login, setLogin] = useState<Auth>();
  const auth = miniAuth || login;
  const [code, setCode] = useState("");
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
      } else if (config.botUsername && entry && !("kind" in entry && entry.kind === "magnet")) {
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

  async function listMagnet() {
    if (!config || pending) return;
    const link = parseTorrentLink(magnet);
    if (link?.kind !== "magnet" || !link.url.includes("xt=urn:btih:")) { setError("invalidMagnet"); return; }
    const controller = new AbortController();
    lookup.current = controller;
    setMagnet(link.url); setAuthorized(false); setError(undefined); setPending("inspect");
    try {
      const result = await request<Inspection>({ action: "inspect", magnet: link.url, publicLookup: true }, controller.signal);
      if (!controller.signal.aborted) showFiles(result, config.maxBytes);
    } catch (error) { if (!controller.signal.aborted) setError(errorKey(error)); }
    finally { if (!controller.signal.aborted) setPending(null); }
  }

  async function upload(file: File) {
    if (!config || pending) return;
    setMagnet("");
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
      remember(next); setJob(next); setInspection(undefined); setLogin(undefined);
    } catch (error) {
      if (error === "login") setLogin(undefined);
      if (error === "expired") setInspection(undefined);
      setError(errorKey(error));
    } finally { setPending(null); }
  }

  async function redeem() {
    if (!config || pending || !miniAuth || code.length !== 10) return;
    setPending("inspect"); setError(undefined); setAuthorized(false);
    try {
      const preview = await request<Inspection>({ action: "redeem", auth: miniAuth, code });
      showFiles(preview, config.maxBytes);
      setCode("");
    } catch (error) {
      setError(error === "expired" || error === "invalid" ? "codeError" : errorKey(error));
    } finally { setPending(null); }
  }

  const showPicker = bot && !job && !resume;
  const enterCode = pairing && !inspection;
  return <ResponsiveDialog open title={t(enterCode && !job ? "enterCode" : "title")} dir={locale === "fa" ? "rtl" : "ltr"}
    className={styles.dialog} closeLabel={t("close")} onClose={close}
    footer={showPicker && selected && auth && <button type="button" data-telegram-start disabled={!canStart} onClick={() => submit("start")}>
      <Send size={18} aria-hidden />{pending === "start" ? t("check") : t("start")}
    </button>}>
    <div className={styles.body}>
      {pending === "inspect" && <div role="status" className={styles.message}><LoaderCircle className={styles.spin} size={19} aria-hidden />{t("check")}</div>}
      {error && <p role="alert">{t(error)}</p>}
      {!pending && !job && (!bot || resume) && <>
        {!error && <p role="status">{t("unavailable")}</p>}
        <button type="button" onClick={() => { setError(undefined); setPending("inspect"); setRevision(n => n + 1); }}>{t("retry")}</button>
      </>}
      {showPicker && enterCode && <form className={styles.pairing} onSubmit={event => {
        event.preventDefault(); void redeem();
      }}>
        <p>{t("codeHint")}</p>
        <label className={styles.files}>{t("oneTime")}
          <input type="text" dir="ltr" data-transfer-code autoComplete="off" autoCapitalize="characters"
            spellCheck={false} placeholder="XXXXX-XXXXX" value={code} maxLength={32} disabled={!!pending}
            onChange={event => setCode(normalizedCode(event.target.value))} />
        </label>
        {!miniAuth && <p role="status">{t("needApp")}</p>}
        <button type="submit" data-telegram-redeem disabled={!!pending || !miniAuth || code.length !== 10}>{t("preview")}</button>
      </form>}
      {showPicker && config && !enterCode && <>
        <p>{t("privacy")}</p>
        <div className={styles.caps}>
          <div>{t("limitLabel")} <bdi dir="ltr">{size(config.maxBytes)}</bdi></div>
          <div>{t("partLabel")} <bdi dir="ltr">{size(config.partBytes)}</bdi></div>
        </div>
        {!pairing && !inspection && <form className={styles.pairing} onSubmit={event => {
          event.preventDefault(); void listMagnet();
        }}>
          <label className={styles.files}>{t("magnet")}
            <input type="text" dir="ltr" autoComplete="off" autoCapitalize="none" spellCheck={false}
              placeholder="magnet:?xt=urn:btih:…" value={magnet} maxLength={8192} disabled={!!pending}
              onChange={event => setMagnet(event.target.value)} />
          </label>
          {magnet.trim() && <><p>{t("lookupHint")}</p>
            <button type="submit" disabled={!!pending} data-magnet-inspect>{t("lookup")}</button></>}
        </form>}
        {!pairing && <label className={styles.picker}>
          <FileUp size={19} aria-hidden />{t("choose")} <bdi dir="ltr">4 MiB</bdi>
          <input type="file" accept=".torrent,application/x-bittorrent" disabled={!!pending}
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }} />
        </label>}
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
            : inspection && <TransferCode key={inspection.ticket + ":" + selected.index} locale={locale}
              ticket={inspection.ticket} index={selected.index} bot={bot} onAuth={setLogin} />}
          {auth && <label className={styles.consent}>
            <input type="checkbox" checked={authorized} disabled={!!pending} onChange={event => setAuthorized(event.target.checked)} />
            {t("consent")}
          </label>}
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
      {bot && (job || selected && auth || enterCode && !miniAuth) && <a className={styles.chat} href={"https://t.me/" + officialBot} target="_blank" rel="noopener noreferrer">
        <Send size={17} aria-hidden /> {t("bot")} <bdi dir="ltr">@{bot}</bdi>
      </a>}
    </div>
  </ResponsiveDialog>;
}

import type { VodLink } from "./types";
import { isDonyayeSource, sourceLinkExpiry, validAlternativeLink } from "./alternative-source-links.mjs";
import {videoCodecHint,sameVideoEdition,unsupportedVideoCodec} from './video-codec';
import {qualityScore, releaseKind} from './release-options';
import {donyayeLinkKey} from './donyaye-link-updates.mjs';

export function isDonyayeSerial(link?: Partial<VodLink>) {
  return isDonyayeSource(link);
}

export function isWizardingCenter(link?: Partial<VodLink>) {
  // The article also lists public mirrors. Only the original delivery host
  // has demonstrated the regional restriction.
  return /^https:\/\/downloads\.wizardingcenter\.com\//i.test(link?.url ?? "");
}

export function usesDolbyDigitalPlus(link?: Partial<VodLink>) {
  const url = link?.url?.split(/[?#]/)[0] ?? "";
  // The 720p filename omits its audio codec. Track headers for both
  // published episodes identify E-AC-3, just like their 1080p counterparts.
  return /(?:^|[./ _-])(?:DDP(?:\d(?:[.]\d)?)?|E-?AC-?3)(?:[. _-]|$)/i.test(url)
    || /^https:\/\/dl5\.sermoviedown\.pw\/Series\/2026\/Harry\.Potter\/S1\/720x265\/Harry\.Potter\.and\.the\.Philosophers\.Stone\.S01E0[12]\.720p\.HEVC\.x265-MeGusta\.Sermovie\.mkv$/i.test(url);
}

export function isRegionalPlaybackSource(link?: Partial<VodLink>) {
  return isWizardingCenter(link) || isDonyayeSerial(link);
}

export function hasFreshPlaybackProof(link: Partial<VodLink>, now = Date.now()) {
  const checked = Date.parse(link.verifiedAt || '');
  return Number.isFinite(checked) && checked <= now && now - checked <= 7 * 86400000;
}

export function samePlaybackEpisode(a: Partial<VodLink>, b: Partial<VodLink>) {
  return (a.season ?? null) === (b.season ?? null) && (a.episode ?? null) === (b.episode ?? null);
}

/** Filename hints, not a codec guarantee. Prefer conventional releases for auto-play. */
export function playbackCodecRisk(link: Partial<VodLink>) {
  const text = [link.url?.split(/[?#]/)[0], link.fileName, link.release].join(" ");
  return Number(/(?:^|[\W_])(?:6CH|8CH|AC3|EAC3|DTS|TrueHD|Atmos|x265|HEVC|10bit)(?:[\W_]|$)/i.test(text));
}

/** Keep explicit episode selections and resume progress after a verified CDN move. */
export function matchesPlaybackSource(link: Partial<VodLink>, url?: string) {
  if (!url) return false;
  if (link.url === url || link.sourceOriginalUrl === url) return true;
  // The saved URL may refer to a host used between two publisher moves.
  if (!link.url?.includes("/DonyayeSerial/") || !url.includes("/DonyayeSerial/")
      || /[?#\\]|%2f|%5c|%00/i.test(url) || /[?#\\]|%2f|%5c|%00/i.test(link.url)) return false;
  const key = donyayeLinkKey(link.url);
  return Boolean(key && donyayeLinkKey(url) === key);
}

/** `stalled` is a network notification, not proof that buffered video cannot play. */
export function needsPlaybackBuffer(media: Pick<HTMLMediaElement, "error" | "readyState" | "paused" | "seeking" | "ended"> | null,
  playRequested = false) {
  if (!media || media.error) return true;
  if (media.ended || media.readyState >= 3) return false;
  if (media.paused && media.readyState >= 1 && !media.seeking && !playRequested) return false;
  return true;
}

/** Only allow a change of Persian subtitle presentation on a checked
 * replacement. The publisher's SoftSub release carries the original audio. */
export function verifiedSubtitleReplacement(active: VodLink, link: VodLink) {
  if (!isDonyayeSerial(active) || isRegionalPlaybackSource(link) || !samePlaybackEpisode(active, link)
      || releaseKind(active.group) !== "softsub" || releaseKind(link.group) !== "hardsub"
      || !validAlternativeLink(link) || sourceLinkExpiry(link) <= Date.now() + 60_000
      || Date.parse(link.verifiedAt!) > Date.now()) return false;
  const file = (source: VodLink) => [source.fileName, source.url.split(/[?#]/)[0], source.label, source.release].join(" ");
  const previous = file(active), replacement = file(link);
  if (/dubbed|dual[ ._-]?audio|دوبله|(?:arabic|english|turkish|french|german|spanish)[ ._-]?(?:soft|hard)?sub/i.test(previous + " " + replacement)) return false;
  const persian = /(?:^|[\W_])(?:farsi|persian)(?=$|[\W_])|فارسی/i;
  const originalPersian = active.subtitles?.length
    ? active.subtitles.some(sub => /^(fa|fas|per|persian|farsi|فارسی)$/i.test(sub.language))
    : persian.test(previous) || /[.]SoftSub[.].*DonyayeSerial[.]/i.test(previous);
  return originalPersian && persian.test(replacement);
}

/** Explicit user choices win; passive history must not pin a regional source. */
export function preferredPlaybackIndex(sources: VodLink[], requested?: string, remembered?: string,
  failed: ReadonlySet<string> = new Set()) {
  const explicit = sources.findIndex(link => matchesPlaybackSource(link, requested));
  if (explicit >= 0) return explicit;
  if (!sources.length) return -1;
  const previous = Math.max(0, sources.findIndex(link => matchesPlaybackSource(link, remembered)));
  const current = sources[previous];
  const untried = (link: VodLink) => !failed.has(link.url) && samePlaybackEpisode(link, current);
  if (!isDonyayeSerial(current)) {
    if (!remembered && !failed.has(current.url)) return previous;
    const safer = sources.findIndex(link => untried(link) && !isDonyayeSerial(link) && sameVideoEdition(link, current)
      && (failed.has(current.url) || playbackCodecRisk(link) < playbackCodecRisk(current)));
    return safer >= 0 ? safer : previous;
  }
  const alternative = sources.findIndex(link => untried(link) && !isDonyayeSerial(link) && sameVideoEdition(link, current));
  if (alternative >= 0) return alternative;
  if (remembered && current.sourceOriginalUrl === remembered && hasFreshPlaybackProof(current) && !failed.has(current.url)) return previous;
  const key = donyayeLinkKey(current.url);
  const refreshed = key && !hasFreshPlaybackProof(current)
    ? sources.findIndex(link => untried(link) && donyayeLinkKey(link.url) === key && hasFreshPlaybackProof(link)) : -1;
  if (refreshed >= 0) return refreshed;
  const subtitled = sources.findIndex(link => untried(link) && verifiedSubtitleReplacement(current, link));
  if (subtitled >= 0) return subtitled;
  return previous;
}

export function regionalPlaybackHint(fa: boolean, link?: Partial<VodLink>) {
  if (isWizardingCenter(link)) {
    const region = fa ? "پخش از مرکز دنیای جادوگری فقط با IP ایران ممکن است." : "Wizarding Center requires an Iranian IP address.";
    if (!link?.url || !videoCodecHint({ ...link, url: link.url }).hevc) return region;
    return region + (fa ? " این نسخه به پشتیبانی HEVC نیاز دارد. اگر تصویر ندارید، فایل را با پخش‌کنندهٔ سازگار باز کنید."
      : " This file needs HEVC support. If video is missing, open the file in a compatible player.");
  }
  return fa
    ? "منبع: دنیای سریال — اگر داخل ایران هستید، VPN خود را خاموش کنید و دوباره تلاش کنید. این منبع ممکن است فقط با IP ایران در دسترس باشد. اگر خارج از ایران هستید، منبع دیگری را انتخاب کنید. این پیام به‌تنهایی تشخیص روشن بودن VPN نیست."
    : "Donyaye Serial source: if you are in Iran, turn off your VPN and retry. This source may require an Iranian IP. If you are abroad, choose another source. This message does not detect whether a VPN is enabled.";
}

export function recoverySources<T extends Partial<VodLink> & Pick<VodLink, "url">>(active: T, sources: T[], options: { differentServerFirst?: boolean } = {}) {
  return sources.map((link, index) => ({ link, index }))
    .filter(({ link }) => link.url !== active.url && samePlaybackEpisode(link, active))
    .sort((a, b) => {
      const score = (link: T) => (options.differentServerFirst && sourceHost(link) !== sourceHost(active) ? 200 : 0)
        + (isDonyayeSerial(link) ? 0 : 100)
        + (sourceHost(link) !== sourceHost(active) ? 20 : 0)
        + (/\.(mp4|m4v|webm|mov)(?:$|[?#])/i.test(link.url) ? 5 : 0)
        + (/dubbed|دوبله/i.test(link.group ?? "") ? 2 : 0);
      return score(b.link) - score(a.link);
    });
}

export function sourceHost(link: Pick<VodLink, "url">) {
  try { return new URL(link.url).hostname; } catch { return ""; }
}
/** Prefer the same edition. A failed regional soft-sub stream can use a
 * verified burned-in Persian alternative without changing audio or episode. */
export function nextPlaybackRecovery(active:VodLink,sources:VodLink[],failed:ReadonlySet<string>,code:number,probe:Pick<HTMLMediaElement,'canPlayType'>|null=null) {
  return recoverySources(active,sources,{differentServerFirst:code!==3})
    .filter(({link})=>!failed.has(link.url)&&(sameVideoEdition(link,active)||verifiedSubtitleReplacement(active,link))&&!unsupportedVideoCodec(link,probe)
      && !(code===3&&videoCodecHint(active).penalty>0&&videoCodecHint(link).penalty>=videoCodecHint(active).penalty))
    .sort((a,b)=>Number(isDonyayeSerial(a.link))-Number(isDonyayeSerial(b.link))
      || Number(sameVideoEdition(b.link,active))-Number(sameVideoEdition(a.link,active))
      || videoCodecHint(a.link).penalty-videoCodecHint(b.link).penalty
      || playbackCodecRisk(a.link)-playbackCodecRisk(b.link)
      || Math.abs(qualityScore(a.link.quality)-qualityScore(active.quality))-Math.abs(qualityScore(b.link.quality)-qualityScore(active.quality)))[0];
}

export function playbackFailureText(code: number, fa: boolean, link?: Partial<VodLink>) {
  if (code === 3 && link?.url && videoCodecHint({ ...link, url: link.url }).hevc) return fa
    ? "این دستگاه نتوانست تصویر HEVC را پخش کند. فایل را در پخش‌کنندهٔ سازگار باز کنید یا در صورت وجود، نسخهٔ H.264 همین قسمت را انتخاب کنید."
    : "This device could not decode HEVC video. Open the file in a compatible player or choose H.264 for this episode if available.";
  if (code === 3) return fa
    ? "تصویر این نسخه روی این دستگاه رمزگشایی نشد. نسخهٔ H.264 / AVC همین قسمت را انتخاب کن؛ ۱۰۸۰ در صورت موجود بودن، وگرنه ۷۲۰. لینک فایل اصلی برای دانلود باقی است."
    : "Video decoding failed on this device. Choose an H.264 / AVC version of the same episode: 1080p if available, otherwise 720p. The original file remains available for download.";
  if (code === 4) return fa
    ? "مرورگر نتوانست این نسخه را باز کند. ممکن است کُدک فایل پشتیبانی نشود یا منبع در دسترس نباشد؛ کیفیت یا منبع دیگری را امتحان کنید."
    : "This version could not be opened. Its codec may be unsupported or its source unavailable. Try another quality or source.";
  return fa ? "ارتباط با منبع فایل قطع شد. دوباره تلاش کنید یا منبع دیگری را انتخاب کنید." : "The connection to the media source failed. Retry or choose another source.";
}

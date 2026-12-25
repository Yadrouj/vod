import type { ArchiveTorrent } from "./archive-torrents";
import { contentRestriction } from "./content-restrictions.mjs";

const byteLimit = 768 * 1024;
const audio = /\b(?:music|audio|songs?|albums?|soundtracks?|concerts?|discography|mp3|podcasts?|audiobooks?)\b|موسیقی|آهنگ|موزیک|ترانه/i;
const local = /(?:^|\.)(?:localhost|localdomain|local|lan|internal|home|arpa|onion|intranet|corp|localhost\.localdomain|localtest\.me|lvh\.me|nip\.io|sslip\.io|xip\.io)$/i;
const unsafe = /[\p{Cc}\p{Bidi_Control}?#\\]/u;

export function allowedTorrentTitle(value: string) {
  return !contentRestriction(value) && !audio.test(value.replace(/_/g, " "));
}

// Inspect path components before URL resolves dot segments or normalizes
// backslashes. A listing must never turn into a file fetch on the server.
function publicUrl(input: string) {
  if (typeof input !== "string" || !input || input.length > 2048 || unsafe.test(input) || input.trim() !== input) return;
  const parts = /^https:\/\/([^/]+)(\/.*)?$/i.exec(input);
  if (!parts || /[:@%\s]/.test(parts[1])) return;
  try {
    const url = new URL(input);
    const labels = url.hostname.split(".");
    // Numeric final labels include normalized IPv4 literals.
    if (url.hostname.length > 253 || labels.length < 2 || local.test(url.hostname)
      || !/^[a-z]/.test(labels.at(-1)!)
      || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return;
    const path = parts[2] || "/";
    if (path.includes("//")) return;
    for (const part of path.split("/")) {
      if (!part) continue;
      const name = decodeURIComponent(part);
      if (name === "." || name === ".." || name.trim() !== name || unsafe.test(name)
        || /[/:]|%[\da-f]{2}/i.test(name)) return;
    }
    if (!contentRestriction(url.href)) return url;
  } catch { /* Malformed URL or percent escapes. */ }
}

/** Recheck saved links before displaying them, including data from older versions. */
export function validateDirectoryFile(input: string): boolean {
  const url = publicUrl(input);
  if (!url || url.href !== input || !/\/[^/]+\.torrent$/i.test(url.pathname)) return false;
  const path = decodeURIComponent(url.pathname);
  return allowedTorrentTitle(path) && path.slice(path.lastIndexOf("/") + 1).length <= 255;
}

// Only examine anchor href attributes. No remote markup is attached to a DOM
// or loaded in a document, even temporarily. Skip comments and raw-text elements.
export function* torrentAnchors(html: string) {
  let skip = "", cursor = 0;
  while (cursor < html.length) {
    const start = html.indexOf("<", cursor);
    if (start < 0) return;
    if (html.startsWith("<!--", start)) {
      const end = html.indexOf("-->", start + 4);
      if (end < 0) return;
      cursor = end + 3;
      continue;
    }
    // Scan each byte at most once, including malformed tags and comments.
    let quote = "";
    cursor = start + 1;
    while (cursor < html.length) {
      const char = html[cursor++];
      if (quote) { if (char === quote) quote = ""; }
      else if (char === '"' || char === "'") quote = char;
      else if (char === ">") break;
    }
    if (html[cursor - 1] !== ">" || cursor - start > 4096) continue;
    const token = html.slice(start, cursor);
    if (skip) {
      if (token.toLowerCase().startsWith("</" + skip) && /^\s*>$/.test(token.slice(skip.length + 2))) skip = "";
      continue;
    }
    const raw = /^<(script|style|noscript|template|textarea|title|iframe)(?=[\s>])/i.exec(token);
    if (raw) { skip = raw[1].toLowerCase(); continue; }
    if (!/^<a\s/i.test(token)) continue;
    const attr = /\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/y;
    attr.lastIndex = 2;
    for (let field; (field = attr.exec(token));) {
      if (field[1].toLowerCase() !== "href") continue;
      const href = field[2] ?? field[3] ?? field[4] ?? "";
      yield href.replace(/&(?:amp|quot|apos|#(\d{1,7}|x[\da-f]{1,6}));/gi, (entity, digits) => {
        if (!digits) return entity.toLowerCase() === "&amp;" ? "&" : entity.toLowerCase() === "&quot;" ? '"' : "'";
        const code = Number(digits[0].toLowerCase() === "x" ? "0" + digits : digits);
        return code <= 0x10ffff ? String.fromCodePoint(code) : "";
      });
      break;
    }
  }
}

async function listing(response: Response, signal: AbortSignal) {
  const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (response.status !== 200 || response.redirected || !response.body
    || (mime !== "text/html" && mime !== "text/plain")
    || Number(response.headers.get("content-length")) > byteLimit) {
    await response.body?.cancel();
    throw Error("Expected a small HTML or text directory");
  }
  const reader = response.body.getReader(), decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0, text = "";
  const stop = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", stop, { once: true });
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > byteLimit) throw Error("Directory is too large");
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
  }
  return mime === "text/html" ? torrentAnchors(text) : text.split(/\r?\n/);
}

/** Run only in response to an explicit action from a client component. */
export async function readTorrentDirectory(input: string, signal: AbortSignal): Promise<ArchiveTorrent[]> {
  const base = publicUrl(input.trim());
  if (typeof window === "undefined" || !base || /\.torrent\/?$/i.test(decodeURIComponent(base.pathname))) {
    throw Error("Expected a public HTTPS directory");
  }
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.throwIfAborted();
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 10_000);
  try {
    const response = await window.fetch(base.href, {
      mode: "cors", credentials: "omit", redirect: "error", cache: "no-store",
      referrerPolicy: "no-referrer", signal: controller.signal,
      headers: { Accept: "text/html, text/plain" },
    });
    const entries = new Map<string, ArchiveTorrent>();
    for (const raw of await listing(response, controller.signal)) {
      const link = raw.trim();
      if (link.length > 2048 || !/\.torrent$/i.test(link) || link.startsWith("//")) continue;
      const absolute = link.startsWith("/") ? base.origin + link
        : /^https:\/\//i.test(link) ? link : base.href + link.replace(/^\.\//, "");
      const file = publicUrl(absolute);
      if (!file || new URL(".", file).href !== base.href || !validateDirectoryFile(file.href)) continue;
      const downloadUrl = file.href;
      entries.set(downloadUrl, {
        id: "dir-" + downloadUrl, title: decodeURIComponent(file.pathname.slice(base.pathname.length)),
        type: "data", year: null, size: null, license: "Directory", licenseUrl: base.href,
        sourceUrl: base.href, downloadUrl,
      });
      if (entries.size >= 1000) break;
    }
    return [...entries.values()];
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

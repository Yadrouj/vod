import { allowedTorrentTitle, validateDirectoryFile } from "./torrent-directory";

export type ImportedTorrent = {
  id: string;
  kind: "ext" | "file" | "magnet";
  title: string;
  url: string;
  source: string;
  directUrl?: string;
  seeders?: number;
  leechers?: number;
  sizeLabel?: string;
  snapshotDate?: string;
  category?: "movies" | "software";
};

const unsafe = /[\p{Cc}\p{Bidi_Control}\uFFFD]/u;
const extPage = /^https:\/\/ext\.to\/([\p{L}\p{N}._~%-]{1,800})-([1-9]\d{0,15})\/?$/iu;
const v1 = /^urn:btih:([a-f\d]{40}|[a-z2-7]{32})$/i;
const v2 = /^urn:btmh:(1220[a-f\d]{64})$/i;

export function validExtSearch(raw: string) {
  const q = raw.trim();
  return q.length >= 2 && q.length <= 120 && !unsafe.test(q)
    && !/^(?:magnet:|https?:)/i.test(q) && allowedTorrentTitle(q);
}

// The same commands can be entered in the main search and in the torrent form.
export function stripTorrentCommand(query: string) {
  // These are ordinary title words, e.g. "The Torrent" or "Torrent of Fire".
  if (/^(?:(?:the|a) torrent|torrent of .+)$/i.test(query)) return query;
  return query
    .replace(/^(?:(?:download\s+)?torrents?(?:\s+files?)?|ext\.to|(?:دانلود\s+)?(?:فایل\s+تورنت|تورنت(?:\s+فایل)?)|टॉरेंट)(?:\s*[:：]\s*|\s+|$)/i, "")
    .replace(/(?:\s+(?:torrents?(?:\s+files?)?|ext\.to|(?:فایل\s+)?تورنت|टॉरेंट)|\.torrent)$/i, "")
    .trim();
}

// Keep explicit torrent searches in SarvNema. Do not send regular suggestions
// or pasted URLs to a third party while the user is still typing.
export function torrentSearchHref(raw = "", explicitOnly = false) {
  const query = raw.trim();
  const stripped = stripTorrentCommand(query);
  if (explicitOnly && query === stripped) return;
  if (!stripped) return explicitOnly && query ? "/torrents" : undefined;
  if (!validExtSearch(stripped) || !/[\p{L}\p{N}]/u.test(stripped)) return;
  return "/torrents?" + new URLSearchParams({ q: stripped });
}

// Only unfiltered title forms can change search surfaces. Keep collection,
// genre, country and other archive searches on the page that owns the filters.
export function torrentFormRedirect(params: Record<string, string | string[] | undefined>) {
  if (typeof params.q !== "string" || !params.q.trim()) return;
  for (const [key, value] of Object.entries(params)) {
    if (key === "q" || !value) continue;
    if (typeof value !== "string") return;
    if (key === "type" || key === "kind") {
      if (!["all", "movie", "film", "series"].includes(value)) return;
    } else if (!["section", "genre", "country", "language", "year", "quality"].includes(key)
        || value.toLowerCase() !== "all") return;
  }
  return torrentSearchHref(params.q, true);
}

function imported(kind: ImportedTorrent["kind"], url: string, title: string, source: string): ImportedTorrent {
  return { id: "link:" + url, kind, url, title, source };
}

// Only keep the identity and display name of a public magnet. Trackers can
// contain private passkeys. Web seeds and peer addresses are not shared either.
function publicMagnet(input: string) {
  if (input.includes("#")) return;
  const params = new URLSearchParams(input.slice("magnet:?".length));
  const topics = params.getAll("xt");
  if (!topics.length || topics.length > 2 || params.getAll("dn").length > 1) return;
  let btih = "", btmh = "";
  for (const topic of topics) {
    const a = topic.match(v1)?.[1], b = topic.match(v2)?.[1];
    if (a && !btih) btih = a.length === 32 ? a.toUpperCase() : a.toLowerCase();
    else if (b && !btmh) btmh = b.toLowerCase();
    else return;
  }
  const name = params.get("dn")?.trim() || "";
  if (name.length > 260 || unsafe.test(name) || /[\\/]/.test(name) || !allowedTorrentTitle(name)) return;
  let url = "magnet:?" + [btih && "xt=urn:btih:" + btih, btmh && "xt=urn:btmh:" + btmh].filter(Boolean).join("&");
  if (name) url += "&dn=" + encodeURIComponent(name);
  const hash = btih || btmh;
  return imported("magnet", url, name || hash, "Magnet · " + hash.slice(0, 10) + "…" + hash.slice(-6));
}

/** Untrusted links are parsed locally. Nothing is fetched or opened on import. */
export function parseTorrentLink(raw: string): ImportedTorrent | undefined {
  const input = raw.trim();
  if (input.length > 8192 || unsafe.test(input)) return;
  if (/^magnet:\?/i.test(input)) return publicMagnet(input);
  const ext = input.match(extPage);
  if (ext) {
    try {
      const slug = decodeURIComponent(ext[1]);
      if (!/^[\p{L}\p{N}._~-]+$/u.test(slug) || !allowedTorrentTitle(slug)) return;
      const title = slug.replace(/[-_]+/g, " ").trim();
      if (!title || title.length > 400) return;
      return imported("ext", "https://ext.to/" + encodeURIComponent(slug) + "-" + ext[2] + "/", title, "ext.to");
    } catch { return; }
  }
  if (!validateDirectoryFile(input)) return;
  const file = new URL(input);
  return imported("file", input, decodeURIComponent(file.pathname.split("/").pop()!), file.hostname);
}

// Fragment data stays out of HTTP requests, referrers and server access logs.
export function readTorrentFragment(hash: string) {
  if (!hash.startsWith("#link=") || hash.length > 9000) return;
  try { return parseTorrentLink(decodeURIComponent(hash.slice(6))); }
  catch { return; }
}

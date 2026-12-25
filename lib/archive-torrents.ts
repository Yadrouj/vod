import { contentRestriction } from "./content-restrictions.mjs";
import { searchText } from "./typo-search";

export const archiveTypes = ["all", "movies", "software", "texts", "data", "image", "web"] as const;
export type ArchiveType = typeof archiveTypes[number];
export type ArchiveTorrent = {
  id: string;
  title: string;
  type: Exclude<ArchiveType, "all">;
  year: number | null;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
  downloadUrl: string;
  /** Bytes in the torrent metadata file, not the size of the collection. */
  size: number | null;
};

const archive = "https://archive.org";
const licenses = new Map([
  ["publicdomain/zero/1.0", "CC0 1.0"],
  ["publicdomain/mark/1.0", "Public Domain Mark 1.0"],
  ["licenses/publicdomain", "Public Domain"],
]);
for (const version of ["1.0", "2.0", "2.5", "3.0", "4.0"]) {
  licenses.set("licenses/by/" + version, "CC BY " + version);
  licenses.set("licenses/by-sa/" + version, "CC BY-SA " + version);
}
// Use quoted values, not URL wildcards, which can fail in advanced search.
const licenseFilter = "(" + [...licenses.keys()].flatMap(path =>
  ["https", "http"].map(protocol => 'licenseurl:"' + protocol + '://creativecommons.org/' + path + '/"')
).join(" OR ") + ")";

type RecordData = Record<string, unknown>;
function record(value: unknown): value is RecordData {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function validArchiveId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(value) && !value.includes("..");
}

function licenseFrom(value: unknown) {
  if (typeof value !== "string") return;
  const path = /^https?:\/\/(?:www\.)?creativecommons\.org\/([a-z0-9./-]+?)\/?$/i.exec(value)?.[1].toLowerCase();
  const license = path && licenses.get(path);
  if (license) return { license, licenseUrl: "https://creativecommons.org/" + path + "/" };
}

function restricted(value: RecordData) {
  return ["access-restricted-item", "is_dark", "private", "noindex"].some(key =>
    value[key] != null && !["false", "0", ""].includes(String(value[key]).toLowerCase()));
}

const audio = /\b(?:music|audio|songs?|albums?|soundtracks?|concerts?|discography|mp3|podcasts?|audiobooks?)\b|موسیقی|آهنگ|موزیک|ترانه/i;
function publicListing(value: unknown, type: ArchiveType, query: string) {
  if (!record(value) || restricted(value)) return;
  const { identifier: id, title, mediatype } = value;
  if (!validArchiveId(id) || id.startsWith("distro-") || typeof title !== "string" || !title.trim() || title.length > 400) return;
  if (!archiveTypes.some(candidate => candidate !== "all" && candidate === mediatype)) return;
  if (type !== "all" && mediatype !== type) return;
  if (contentRestriction({ id, title }) || audio.test([title, id, value.collection].join(" ").replace(/_/g, " "))) return;
  if (query && !(" " + searchText(title) + " ").includes(" " + query + " ")) return;
  const license = licenseFrom(value.licenseurl);
  if (!license) return;
  const date = String(value.year ?? value.date ?? "");
  return { id, title: title.trim(), type: mediatype as ArchiveTorrent["type"],
    year: /^(?:1\d{3}|20\d{2})(?:$|-)/.test(date) ? Number(date.slice(0, 4)) : null, ...license };
}

// Only JSON search results and item metadata can be requested. The service
// never follows a redirect, downloads a torrent or contacts any peers.
async function archiveJson(url: URL, signal: AbortSignal, fetcher: typeof fetch) {
  const response = await fetcher(url, {
    redirect: "error", cache: "no-store", signal,
    headers: { Accept: "application/json", "User-Agent": "SarvNema/1.0 (+https://sarvnema.ir) metadata search" },
  });
  return JSON.parse(await boundedText(response, 1_500_000)) as unknown;
}

export async function boundedText(response: Response, limit: number) {
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new Error("Archive metadata unavailable");
  }
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let bytes = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new Error("Archive metadata too large");
      text += decoder.decode(value, { stream: true });
    }
  } finally { await reader.cancel(); }
  return text + decoder.decode();
}

async function lookup(id: string, signal: AbortSignal, fetcher: typeof fetch, type: ArchiveType, query: string) {
  const data = await archiveJson(new URL("/metadata/" + id, archive), signal, fetcher);
  if (!record(data) || restricted(data) || !Array.isArray(data.files)) return null;
  const item = publicListing(data.metadata, type, query);
  if (item?.id !== id) return null;
  const name = id + "_archive.torrent";
  let file: RecordData | undefined;
  for (const entry of data.files) {
    if (!record(entry)) continue;
    if (entry.source === "original" && /\.(?:mp3|ogg|flac|opus|aac|wav|m4a)$/i.test(String(entry.name))) return null;
    if (entry.name === name && entry.format === "Archive BitTorrent" && !restricted(entry)) file = entry;
  }
  if (!file || file.size != null && (!/^\d+$/.test(String(file.size)) || Number(file.size) <= 0 ||
    Number(file.size) > 4 * 1024 * 1024)) return null;
  const size = Number(file.size);
  return { ...item, sourceUrl: archive + "/details/" + id, downloadUrl: archive + "/download/" + id + "/" + name,
    size: Number.isSafeInteger(size) && size > 0 ? size : null };
}

export function archiveQuery(input: string) {
  // Normalize punctuation and scripts before adding fixed search operators.
  return searchText(input, 120);
}

export async function archiveTorrentById(id: string, fetcher: typeof fetch = fetch): Promise<ArchiveTorrent | null> {
  if (!validArchiveId(id) || id.startsWith("distro-") || contentRestriction(id)) return null;
  return lookup(id, AbortSignal.timeout(7_000), fetcher, "all", "");
}

export type TorrentSearch = { item: string } | { query: string; type: ArchiveType };
export async function archiveTorrents(input: TorrentSearch, fetcher: typeof fetch = fetch): Promise<ArchiveTorrent[]> {
  if ("item" in input) {
    const result = await archiveTorrentById(input.item, fetcher);
    return result ? [result] : [];
  }
  const signal = AbortSignal.timeout(10_000);
  const query = archiveQuery(input.query);
  if (query.length < 2 || !archiveTypes.includes(input.type) || contentRestriction(query)) return [];
  const media = input.type === "all" ? "(" + archiveTypes.slice(1).map(value => "mediatype:" + value).join(" OR ") + ")"
    : "mediatype:" + input.type;
  const url = new URL("/advancedsearch.php", archive);
  url.searchParams.set("q", [media, 'format:"Archive BitTorrent"', 'title:"' + query + '"', licenseFilter].join(" AND "));
  for (const key of ["identifier", "title", "year", "mediatype", "collection", "licenseurl", "access-restricted-item"]) {
    url.searchParams.append("fl[]", key);
  }
  url.searchParams.set("output", "json");
  url.searchParams.set("rows", "20");
  const data = await archiveJson(url, signal, fetcher);
  if (!record(data) || !record(data.response) || !Array.isArray(data.response.docs)) throw new Error("Invalid search response");
  const candidates = new Set<string>();
  for (const doc of data.response.docs) {
    const candidate = publicListing(doc, input.type, query);
    if (candidate) candidates.add(candidate.id);
    if (candidates.size === 8) break;
  }
  const ids = [...candidates], results: ArchiveTorrent[] = [];
  let failures = 0;
  for (let start = 0; start < ids.length && !signal.aborted; start += 4) {
    const batch = await Promise.allSettled(ids.slice(start, start + 4).map(id => lookup(id, signal, fetcher, input.type, query)));
    for (const result of batch) {
      if (result.status === "rejected") failures++;
      else if (result.value) results.push(result.value);
    }
  }
  if (!results.length && (failures || signal.aborted)) throw new Error("Archive metadata unavailable");
  return results.sort((a, b) => Number(searchText(b.title) === query) - Number(searchText(a.title) === query));
}

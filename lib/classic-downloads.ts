import { classicSource } from "./classic-sources";
import { getClassicPlaybackSources, getOldIranianYouTubeVideos } from "./old-iranian-media";
import { contentRestriction } from "./content-restrictions.mjs";
import type { VodCard } from "./types";

const validId = /^[A-Za-z0-9_-]{11}$/;
const youtube = new Set(["www.youtube.com", "youtube.com", "m.youtube.com", "music.youtube.com"]);
const embeds = new Set(["youtube-nocookie.com", "www.youtube-nocookie.com"]);

// Only the video ID is used for lookup. Never send the submitted URL to a remote host.
export function classicVideoId(input: string) {
  const text = input.trim();
  if (validId.test(text)) return text;
  if (!text || text.length > 2048 || /[\\\s]/.test(text)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : "https://" + text);
    if (url.username || url.password || url.port || !/^https?:$/.test(url.protocol)) return null;
    const { hostname, pathname } = url;
    let value: string | undefined;
    if (hostname === "youtu.be") value = /^\/([^/]+)\/?$/.exec(pathname)?.[1];
    else if (youtube.has(hostname)) {
      const values = url.searchParams.getAll("v");
      if (pathname === "/watch" && values.length === 1) value = values[0];
      else value = /^\/(?:shorts|embed|live)\/([^/]+)\/?$/.exec(pathname)?.[1];
    } else if (embeds.has(hostname)) value = /^\/embed\/([^/]+)\/?$/.exec(pathname)?.[1];
    return value && validId.test(value) ? value : null;
  } catch { return null; }
}

// Historical references identify a film, but only its current reviewed uploads
// can become the selected player. Preserve the default order for stale links.
export function classicWatchUploads(item: Pick<VodCard, "id" | "imdbCode" | "title" | "persianTitle">, requested?: unknown) {
  const rows = getClassicPlaybackSources(item.id) ?? getClassicPlaybackSources(item.imdbCode);
  if (!rows) return null;
  const uploads = rows.filter(source => source.playbackStatus !== "unavailable" &&
    validId.test(source.videoId) && !contentRestriction({ title: item.title, persianTitle: item.persianTitle, source }));
  const selected = uploads.findIndex(row => row.videoId === requested);
  if (selected > 0) uploads.unshift(...uploads.splice(selected, 1));
  return uploads;
}

export function matchClassicVideo(items: VodCard[], videoId: string) {
  if (!validId.test(videoId)) return null;
  for (const item of items) {
    const sources = getOldIranianYouTubeVideos(item.imdbCode) ?? getOldIranianYouTubeVideos(item.id);
    const source = sources?.find(row => row.videoId === videoId);
    if (!source || contentRestriction({title:item.title, persianTitle:item.persianTitle, source})) continue;
    const uploads = classicWatchUploads(item, videoId);
    return { item, source, upload: uploads?.[0], classic:classicSource(item.imdbCode) ?? classicSource(item.id) };
  }
  return null;
}

export function classicDownloadFiles(id: string) {
  const row = classicSource(id);
  if (!row?.license) return [];
  return row.files.flatMap(file => {
    const isCommons = /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/[^?#]+\.webm$/.test(file.url);
    const isArchive = /^https:\/\/archive\.org\/download\/the-lovers-wind-(?:persian|english)\/[^/?#]+\.mp4$/.test(file.url);
    if (!isCommons && !isArchive) return [];
    return [{
      href: file.url + "?download=1",
      label: [file.lang === "fa" ? "FA" : "EN", file.height && file.height + "p", isCommons ? "WebM" : "MP4", Math.ceil(file.bytes/1048576) + " MB"].filter(Boolean).join(" · "),
      source: "source" in file && file.source ? file.source : row.source,
      provider: isCommons ? "Wikimedia Commons" : "Internet Archive",
    }];
  });
}

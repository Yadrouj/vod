import { historyEpisode, type ProgressEntry } from "./media-history";
import { isDonyayeSerial, matchesPlaybackSource, samePlaybackEpisode } from "./playback-help";
import type { VodLink } from "./types";

// Evidence belongs to the current viewer and network. Never mark a host or
// every quality unavailable because a single file failed on one device.
const storageKey = "sarvnema_failed_video_files";
const cooldown = 10 * 60_000;

// Retired Wizarding Center links may be the only episode hint in a bookmark.
// Only extract the identity. The URL used for playback must come from sources.
const legacyPotterFile = /^https:\/\/downloads\.wizardingcenter\.com\/Harry\.Potter\.and\.the\.Philosophers\.Stone\.S01E0([1-8])\.(?:720|1080|2160)p\.[\w.-]{1,160}\.(?:mkv|mp4)$/i;

export function watchSourceSelection(sources: VodLink[], itemId: string, resume?: string, season?: number, episode?: number) {
  const matched = sources.find(link => matchesPlaybackSource(link, resume));
  if (matched) return { sources, requested: matched, initialSource: resume };

  const legacy = itemId === "tt13918446" && resume ? legacyPotterFile.exec(resume) : null;
  const targetSeason = season ?? (legacy ? 1 : undefined);
  const targetEpisode = episode ?? (legacy ? Number(legacy[1]) : undefined);
  const requested = targetSeason !== undefined && targetEpisode !== undefined
    ? sources.find(link => link.season === targetSeason && link.episode === targetEpisode)
    : undefined;
  if (requested && legacy && requested.season === 1 && requested.episode === Number(legacy[1]) && !requested.sourceOriginalUrl) {
    // Keep the old key only on this player instance for resume history. Never
    // mutate shared catalog links or transfer progress to a different episode.
    const replacement = { ...requested, sourceOriginalUrl: resume };
    return { sources: sources.map(link => link === requested ? replacement : link), requested: replacement, initialSource: resume };
  }
  return { sources, requested, initialSource: requested?.url ?? resume };
}

function recentFailures(now: number): Map<string, number> {
  try {
    const rows: unknown = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
    if (!Array.isArray(rows)) return new Map();
    const usable = new Map<string, number>();
    for (const row of rows.slice(-16)) {
      if (Array.isArray(row) && typeof row[0] === "string" && Number.isFinite(row[1])
          && row[1] <= now && now - row[1] < cooldown) usable.set(row[0], row[1]);
    }
    return usable;
  } catch { return new Map(); }
}

/** An expired or replaced URL can still identify a saved title, but only
 * transfer a series timestamp when both season and episode are known. */
export function savedPlayback(sources: VodLink[], saved: Record<string, ProgressEntry | number>,
  itemId?: string, series = false, selected?: string) {
  const entries = Object.entries(saved).sort(([, a], [, b]) =>
    (typeof b === "number" ? 0 : b.at) - (typeof a === "number" ? 0 : a.at));
  for (const [url, entry] of entries) {
    if (selected && selected !== url) continue;
    let source = sources.find(link => matchesPlaybackSource(link, url));
    if (!source && itemId && typeof entry !== "number" && entry.itemId === itemId) {
      const episode = series ? historyEpisode(entry) : null;
      if (series && !episode) continue;
      source = sources.find(link => !episode || samePlaybackEpisode(link, episode));
    }
    if (source) return { source, url, time: typeof entry === "number" ? entry : entry.time };
  }
}

export function failedPlaybackSources(sources: VodLink[], now = Date.now()) {
  const failures = recentFailures(now);
  const urls = new Set<string>();
  for (const link of sources) {
    const at = failures.get(link.url);
    if (at && !(Date.parse(link.verifiedAt || "") > at)) urls.add(link.url);
  }
  return urls;
}

export function notePlaybackResult(link: VodLink, failed: boolean, now = Date.now()) {
  if (!isDonyayeSerial(link)) return;
  try {
    const url = new URL(link.url);
    // Do not store signed links, tokens, or embedded credentials.
    if (url.username || url.password || url.search || url.hash) return;
    const previous = recentFailures(now);
    if (!previous.delete(link.url) && !failed) return;
    if (failed) previous.set(link.url, now);
    sessionStorage.setItem(storageKey, JSON.stringify([...previous].slice(-16)));
  } catch { /* Private storage may be unavailable. Recovery still works in memory. */ }
}

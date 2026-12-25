import type { ArchiveTorrent } from "./archive-torrents";
import { validateDirectoryFile } from "./torrent-directory";
import { parseTorrentLink } from "./torrent-links";

export const torrentStorage = "sarvnema:torrents:v1";
export type Bookmark = Pick<ArchiveTorrent, "id" | "title">;

export function torrentHref(id: string) {
  if (id.startsWith("link:")) return "/torrents?view=ext#link=" + encodeURIComponent(id.slice(5));
  return id.startsWith("dir-") ? id.slice(4) : "/torrents?item=" + encodeURIComponent(id);
}

// Bookmarks store only a title and identifier. Resolve current file locations
// and availability again when a link is opened, including after a share.
export function readBookmarks(raw: string | null): Bookmark[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const saved = new Map<string, Bookmark>();
    for (const entry of parsed) {
      if (!entry || typeof entry.id !== "string" || typeof entry.title !== "string") continue;
      const {id, title} = entry;
      if (id.startsWith("link:")) {
        const result = parseTorrentLink(id.slice(5));
        if (result && result.id === id) saved.set(id, { id, title: result.title });
        continue;
      }
      if (id.startsWith("dir-") ? !validateDirectoryFile(id.slice(4))
        : !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(id) || id.includes("..")) continue;
      if (!title.trim() || title.length > 500) continue;
      saved.set(id, { id, title });
    }
    return [...saved.values()];
  } catch { return []; }
}

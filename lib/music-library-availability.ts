import { lstat, readdir } from "node:fs/promises";
import path from "node:path";
import type { MusicIndex, MusicSource } from "./music-types";

export function localMusicPath(root: string, source: MusicSource) {
  const name = source.basePath;
  if (!root || source.provider !== "melodify" || !name || /[\0\\/:]/u.test(name) || !/\.mp3$/iu.test(name)) return;
  const file = path.resolve(root, name);
  if (path.dirname(file) === path.resolve(root) && path.basename(file) === name) return file;
}

export async function localMusicInfo(file: string) {
  const info = await lstat(file).catch(() => null);
  return info?.isFile() && info.size > 0 ? info : null;
}

// Read only directory entries and metadata. Limit concurrent disk work even
// when the entire library is mounted. Do not confuse an old export with a
// current inventory, or rebuild the large catalog for an unchanged inventory.
async function scan(base: MusicIndex, root: string) {
  const files = new Set<string>();
  if (!root) return files;
  const names = new Set(await readdir(root).catch(() => []));
  if (!names.size) return files;
  const pending = new Map<string, string>();
  for (const track of base.tracks) for (const source of track.sources) {
    if (!source.basePath || !names.has(source.basePath)) continue;
    const file = localMusicPath(root, source);
    if (file) pending.set(source.basePath, file);
  }
  const entries = pending.entries();
  await Promise.all(Array.from({ length: Math.min(12, pending.size) }, async () => {
    for (const [name, file] of entries) if (await localMusicInfo(file)) files.add(name);
  }));
  return files;
}

type Inventory = {
  base: MusicIndex; root: string; files?: Set<string>; checkedAt?: number;
  value?: MusicIndex; pending?: Promise<MusicIndex>;
};
let inventory: Inventory | undefined;

export async function availableMusicLibrary(base: MusicIndex, now = Date.now()) {
  const root = process.env.MELODIFY_LIBRARY_DIR?.trim() || "";
  if (!inventory || inventory.base !== base || inventory.root !== root) inventory = { base, root };
  const current = inventory;
  if (current.value && current.checkedAt !== undefined && now - current.checkedAt < 30_000) return current.value;
  if (current.pending) return current.pending;
  current.pending = scan(base, root).then(files => {
    current.checkedAt = now;
    if (current.value && current.files?.size === files.size && [...files].every(name => current.files!.has(name))) return current.value;
    current.files = files;
    const tracks = base.tracks.map(track => ({ ...track, sources: track.sources.map(source =>
      source.provider !== "melodify" ? source : {
        ...source, available: source.available !== false && files.has(source.basePath ?? ""),
      }),
    }));
    return current.value = { ...base, tracks };
  }).finally(() => { current.pending = undefined; });
  return current.pending;
}

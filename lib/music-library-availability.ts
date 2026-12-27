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

// Neither the mount nor its optional 128k folder may point through a symlink.
async function localFolder(folder: string) {
  return folder && (await lstat(folder).catch(() => null))?.isDirectory() ? folder : undefined;
}

/** Recheck just one authorised filename for playback, even during the interval
 * between directory scans. An original always wins over a smaller copy. */
export async function localMusicFile(source: MusicSource) {
  const root = process.env.MELODIFY_LIBRARY_DIR?.trim() || "";
  const original = localMusicPath(root, source);
  if (!original || source.available === false || !(await localFolder(root))) return;
  const info = await localMusicInfo(original);
  if (info) return { file: original, info };
  const folder = await localFolder(path.join(root, "128k"));
  const file = folder && localMusicPath(folder, source);
  if (!file) return;
  const copy = await localMusicInfo(file);
  if (copy) return { file, info: copy };
}

type Files = Map<string, "original" | "128k">;

// Read only directory entries and metadata. Limit concurrent disk work even
// when the entire library is mounted. Do not confuse an old export with a
// current inventory, or rebuild the large catalog for an unchanged inventory.
async function scan(base: MusicIndex, root: string) {
  const files: Files = new Map();
  if (!(await localFolder(root))) return files;
  await scanFolder(base, root, files, "original");
  const copies = await localFolder(path.join(root, "128k"));
  if (copies) await scanFolder(base, copies, files, "128k");
  return files;
}

async function scanFolder(base: MusicIndex, root: string, files: Files, quality: "original" | "128k") {
  const names = new Set(await readdir(root).catch(() => []));
  if (!names.size) return;
  const pending = new Map<string, string>();
  for (const track of base.tracks) for (const source of track.sources) {
    if (!source.basePath || files.has(source.basePath) || !names.has(source.basePath)) continue;
    const file = localMusicPath(root, source);
    if (file) pending.set(source.basePath, file);
  }
  const entries = pending.entries();
  await Promise.all(Array.from({ length: Math.min(12, pending.size) }, async () => {
    for (const [name, file] of entries) if (await localMusicInfo(file)) files.set(name, quality);
  }));
}

type Inventory = {
  base: MusicIndex; root: string; files?: Files; checkedAt?: number;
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
    const previous = current.files;
    if (current.value && previous?.size === files.size && [...files].every(([name, quality]) => previous.get(name) === quality)) return current.value;
    current.files = files;
    const tracks = base.tracks.map(track => ({ ...track, sources: track.sources.map(source =>
      source.provider !== "melodify" ? source : {
        ...source, available: source.available !== false && files.has(source.basePath ?? ""),
        ...(files.get(source.basePath ?? "") === "128k" ? { quality: "128", label: "Melodify · 128 kbps" } : {}),
      }),
    }));
    return current.value = { ...base, tracks };
  }).finally(() => { current.pending = undefined; });
  return current.pending;
}

// Keep fallback discovery independent of whether the disk is mounted today.
// A later removal must still reveal the same catalogue-approved alternatives.
export function withoutLocalFiles(base: MusicIndex): MusicIndex {
  return { ...base, tracks: base.tracks.map(track => ({ ...track, sources: track.sources.map(source =>
    source.provider === "melodify" ? { ...source, available: false } : source,
  ) })) };
}

/** Project a mount change onto an existing snapshot. Share all unrelated
 * artist, song and release objects, including the much larger scraped list. */
export function withLocalFiles<T extends MusicIndex>(base: T, inventory: MusicIndex): T {
  const files = new Map<string, MusicSource>();
  for (const track of inventory.tracks) {
    const source = track.sources.find(s => s.provider === "melodify");
    if (source) files.set(track.id, source);
  }
  let tracks: MusicIndex["tracks"] | undefined;
  for (let i = 0; i < base.tracks.length; i++) {
    const track = base.tracks[i];
    const file = files.get(track.id);
    if (!file) continue;
    const local = track.sources.find(source => source.provider === "melodify" &&
      source.basePath === file.basePath && source.url === file.url);
    if (!local || (local.available === file.available && local.quality === file.quality && local.label === file.label)) continue;
    const others = track.sources.filter(source => source !== local);
    tracks ??= base.tracks.slice();
    tracks[i] = { ...track, sources: file.available && file.playback !== false ? [file, ...others] : [...others, file] };
  }
  return tracks ? { ...base, tracks } : base;
}

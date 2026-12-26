import { mkdtemp, readdir, lstat, rm, statfs } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const prefix = "sarvnema-torrent-";
export async function makeTransferDirectory(bytes: number, root = tmpdir()) {
  const { bavail, bsize } = await statfs(root);
  if (bavail * bsize < bytes + 10_000_000_000) throw Error("busy");
  return mkdtemp(join(root, prefix));
}

export function removeTransferDirectory(path: string) {
  return rm(path, { force: true, recursive: true, maxRetries: 3, retryDelay: 200 });
}

// The production container runs one app process. Sweep only that process's
// private work directories after a crash. Never follow symlinks.
export async function sweepTransfers(root = tmpdir(), olderThan = Date.now() - 3600000) {
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^sarvnema-torrent-[a-zA-Z0-9]{6}$/.test(entry.name)) continue;
    const directory = join(root, entry.name);
    const stat = await lstat(directory).catch(() => null);
    if (stat?.isDirectory() && stat.mtimeMs < olderThan && stat.uid === process.getuid?.()) {
      await removeTransferDirectory(directory);
    }
  }
}

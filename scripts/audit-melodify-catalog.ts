/** Read-only inventory. Run with node --import tsx scripts/audit-melodify-catalog.ts.
 * Reads published metadata and file availability only. Does not probe any media. */
import { readFile } from "node:fs/promises";
import { availableMusicLibrary } from "../lib/music-library-availability";
import { hasMusicPlayback } from "../lib/music-availability";
import { combineMusicLibraries, loadHostedMusic, withHostedRecovery } from "../lib/hosted-music";
import { withRecoveredMusicSources } from "../lib/music-library-merge";
import { withCatalogRecovery } from "../lib/music-catalog-recovery";
import type { MusicIndex } from "../lib/music-types";

async function inventory() {
  const read = async (name: string): Promise<MusicIndex> =>
    JSON.parse(await readFile("public/data/" + name + ".json", "utf8"));
  const [imports, hosted, catalog] = await Promise.all([
    read("melodify-library").then(library => availableMusicLibrary(library)),
    loadHostedMusic(), read("music-index"),
  ]);
  const previous = combineMusicLibraries(withHostedRecovery(imports, hosted), hosted);
  const result = withCatalogRecovery(catalog, previous);
  const existing = new Set(previous.tracks.filter(t => hasMusicPlayback(withRecoveredMusicSources(t))).map(t => t.id));
  const final = new Map(result.tracks.map(t => [t.id, withRecoveredMusicSources(t)]));
  let mounted = 0, prior = 0, added = 0;
  const providers = new Map<string, number>();
  const unmatched: string[] = [];
  for (const track of imports.tracks) {
    if (hasMusicPlayback(track)) mounted++;
    if (existing.has(track.id)) { prior++; continue; }
    const found = final.get(track.id);
    if (!found || !hasMusicPlayback(found)) { unmatched.push(track.id); continue; }
    const provider = found.sources[0].provider!;
    providers.set(provider, (providers.get(provider) ?? 0) + 1);
    added++;
  }
  console.log(JSON.stringify({ metadataOnly: true, imports: imports.tracks.length, mounted,
    prior, added, byProvider: Object.fromEntries(providers), total: prior + added,
    unresolved: unmatched.length, ...(process.argv.includes("--ids") ? { unmatched } : {}) }));
}
void inventory();

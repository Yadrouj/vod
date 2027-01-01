import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { applyVideoReleaseIndex, mergeVideoRelease, type VideoReleaseBundle } from './bundled-video-release';
import type { VodCatalogIndex, VodItem } from './types';

// Docker ships lib/data alongside the server. Load the fixed release list once
// during server warmup instead of compiling 68 MB of source links into Next
// chunks and parsing them again when the first page or API handler is loaded.
// Turbopack substitutes a virtual __dirname. The tsx scripts also run from
// staging directories, where the actual source directory is the fallback.
const projectData = path.join(process.cwd(), 'lib', 'data');
const directory = existsSync(projectData) ? projectData : path.join(__dirname, 'data');
const runtime = globalThis as typeof globalThis & { sarvnemaVideoReleases?: VideoReleaseBundle[] };
let localReleases: VideoReleaseBundle[] | undefined;
function releases() {
  if (localReleases) return localReleases;
  if (process.env.NODE_ENV === 'production' && runtime.sarvnemaVideoReleases) {
    return localReleases = runtime.sarvnemaVideoReleases;
  }
  const read = (name: string) => JSON.parse(readFileSync(path.join(directory, name + '.json'), 'utf8')) as VideoReleaseBundle;
  const loaded = [read('media-refresh-2026-11-14-vod'), read('media-refresh-2026-11-17-vod'), read('legacy-search-additions')];
  for (const date of ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-11', '2026-12-25', '2026-12-30', '2027-01-01']) {
    const fresh = read(`media-refresh-${date}-vod`);
    // Keep extra encodes in the original release so search counts all files
    // and a source update never replaces the latest batch of new titles.
    if (date === '2026-12-25') {
      const supplement = read('donyaye-potter-2026-12-27');
      for (const { imdbCode } of supplement.items) {
        const index = fresh.items.findIndex(item => item.imdbCode === imdbCode);
        if (index >= 0) fresh.items[index] = mergeVideoRelease(fresh.items[index], imdbCode, supplement) ?? fresh.items[index];
      }
    }
    for (let start = 0; start < fresh.items.length; start += 500) {
      loaded.push({ ...fresh, items: fresh.items.slice(start, start + 500) });
    }
  }
  // Supplement the existing live title without displacing the latest arrivals batch.
  loaded.push(read('hunger-games-2026'));
  if (process.env.NODE_ENV === 'production') runtime.sarvnemaVideoReleases = loaded;
  localReleases = loaded;
  return loaded;
}

/** Keep earlier checked additions when publishing another incremental batch. */
export function mergeCurrentVideoRelease(item: VodItem | null, id: string): VodItem | null {
  return releases().reduce((current, release) => mergeVideoRelease(current, id, release), item);
}

export function applyCurrentVideoReleaseIndex(index: VodCatalogIndex, includeNew = true): VodCatalogIndex {
  return releases().reduce((current, release) => applyVideoReleaseIndex(current, release, includeNew), index);
}

/** The mounted monitor snapshot can predate the latest bundled catalogue. */
export function latestVideoArrivals(asOf = Infinity) {
  const batches = releases().filter(batch => batch.newTitleIds?.length && Date.parse(batch.observedAt) <= asOf);
  if (!batches.length) return { observedAt: new Date(0).toISOString(), items: [] };
  const observedAt = batches.at(-1)!.observedAt;
  const items = batches.filter(batch => batch.observedAt === observedAt).flatMap(batch => {
    const added = new Set(batch.newTitleIds);
    return batch.items.filter(item => added.has(item.imdbCode));
  });
  return { observedAt, items };
}

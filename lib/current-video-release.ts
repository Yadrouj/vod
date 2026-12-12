import previous from './data/media-refresh-2026-11-14-vod.json';
import latest from './data/media-refresh-2026-11-17-vod.json';
import legacySearch from './data/legacy-search-additions.json';
import refreshed from './data/media-refresh-2026-12-01-vod.json';
import today from './data/media-refresh-2026-12-02-vod.json';
import december4 from './data/media-refresh-2026-12-04-vod.json';
import december11 from './data/media-refresh-2026-12-11-vod.json';
import { applyVideoReleaseIndex, mergeVideoRelease, type VideoReleaseBundle } from './bundled-video-release';
import type { VodCatalogIndex, VodItem } from './types';

const batches: VideoReleaseBundle[] = [];
for (const fresh of [refreshed,today,december4,december11] as unknown as VideoReleaseBundle[])
  for (let start = 0; start < fresh.items.length; start += 500) batches.push({ ...fresh, items: fresh.items.slice(start, start + 500) });
const releases = [previous, latest, legacySearch, ...batches] as unknown as VideoReleaseBundle[];

/** Keep earlier checked additions when publishing another incremental batch. */
export function mergeCurrentVideoRelease(item: VodItem | null, id: string): VodItem | null {
  return releases.reduce((current, release) => mergeVideoRelease(current, id, release), item);
}

export function applyCurrentVideoReleaseIndex(index: VodCatalogIndex, includeNew = true): VodCatalogIndex {
  return releases.reduce((current, release) => applyVideoReleaseIndex(current, release, includeNew), index);
}

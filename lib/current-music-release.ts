import previous from './data/media-refresh-2026-11-14-music.json';
import latest from './data/media-refresh-2026-11-17-music.json';
import refreshed from './data/media-refresh-2026-12-01-music.json';
import today from './data/media-refresh-2026-12-02-music.json';
import december4 from './data/media-refresh-2026-12-04-music.json';
import { applyMusicReleaseBundle, type MusicReleaseBundle } from './bundled-music-release';
import type { MusicIndex } from './music-types';
import {musicdelRelease} from './musicdel-selections';
import { regionalMusicReleases } from './regional-music-collections';
import { uploadedMusic } from './uploaded-music';
import mostafaJavidan from './data/mostafa-javidan.json';
import december11 from './data/media-refresh-2026-12-11-music.json';
import december25 from './data/media-refresh-2026-12-25-music.json';

import winterMusic from './data/media-refresh-2026-12-25-evening-music.json';
import december30 from './data/media-refresh-2026-12-30-music.json';
import january1 from './data/media-refresh-2027-01-01-music.json';

const batches: MusicReleaseBundle[] = [];
for (const fresh of [refreshed,today,december4,december11,december25,winterMusic,december30,january1] as unknown as MusicReleaseBundle[])
  for (let start = 0; start < fresh.tracks.length; start += 180) batches.push({ ...fresh, tracks: fresh.tracks.slice(start, start + 180) });
const releases = [previous, latest, musicdelRelease, ...regionalMusicReleases, ...batches, uploadedMusic, mostafaJavidan] as unknown as MusicReleaseBundle[];
/** Invalidate compact suggestion snapshots whenever a bundled refresh changes. */
export const currentMusicReleaseStamp = releases.map(release => release.observedAt).join('|');

/** Use the same checked releases on full, home, landing and artist indexes. */
export function applyCurrentMusicReleases<T extends MusicIndex>(index: T): T {
  return releases.reduce((current, release) => applyMusicReleaseBundle(current, release), index);
}

import path from 'node:path';
import { readFileSnapshot, type FileSnapshot } from './file-snapshot';
import type { CreatorProfiles } from './creator-profile-types';

const file = path.resolve(process.env.VOD_DATA_DIR || path.join(process.cwd(), 'public/data'), 'creator-profiles.json');
const snapshot: FileSnapshot<CreatorProfiles> = {};
const empty: CreatorProfiles = { version: 1, researchedAt: '', peopleUpdatedAt: '', musicUpdatedAt: '', selection: '', directors: [], singers: [] };

/** Shared by profiles, the catalog and the search worker, without importing
 * the music loader back into itself or bundling biography text in a browser. */
export function loadCreatorProfiles(): Promise<CreatorProfiles> {
  return readFileSnapshot(file, snapshot).catch(() => empty);
}

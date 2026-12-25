import type { MoodPlaylist } from './mood-playlists';
import type { MusicTrack } from './music-types';
import snapshot from './data/winter-collections-2026.json';

// Six small editorial selections can be opened without parsing the full
// archive. Snapshot IDs and attribution are identical to their catalog entries.
export const winterCollections = snapshot.playlists as MoodPlaylist[];
export const winterTracks = snapshot.tracks as MusicTrack[];

import data from './data/regional-music-collections.json';
import type { MusicReleaseBundle } from './bundled-music-release';
import type { MoodPlaylist } from './mood-playlists';

export const regionalMusic = data as unknown as MusicReleaseBundle & { playlists: MoodPlaylist[] };
// Keep each overlay bounded, even when several source playlists are refreshed.
export const regionalMusicReleases: MusicReleaseBundle[] = [];
for (let start = 0; start < regionalMusic.tracks.length; start += 180) {
  regionalMusicReleases.push({ ...regionalMusic, tracks: regionalMusic.tracks.slice(start, start + 180) });
}

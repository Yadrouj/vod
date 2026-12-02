import data from './data/regional-music-collections.json';
import updated from './data/regional-music-collections-2026-12-01.json';
import today from './data/regional-music-collections-2026-12-02.json';
import type { MusicReleaseBundle } from './bundled-music-release';
import type { MoodPlaylist } from './mood-playlists';

type RegionalRelease = MusicReleaseBundle & { playlists: MoodPlaylist[] };
const versions = [data, updated, today] as unknown as RegionalRelease[];
export const regionalMusic: RegionalRelease = { ...versions[2],
  tracks: [...new Map(versions.flatMap(version => version.tracks.map(track => [track.id, track] as const))).values()],
  artists: [...new Map(versions.flatMap(version => (version.artists || []).map(artist => [artist.slug, artist] as const))).values()],
};
// Keep each overlay bounded, even when several source playlists are refreshed.
export const regionalMusicReleases: MusicReleaseBundle[] = [];
for (const version of versions) for (let start = 0; start < version.tracks.length; start += 180) {
  regionalMusicReleases.push({ ...version, tracks: version.tracks.slice(start, start + 180) });
}

import bundle from './data/music-upload-2026-12-05.json';
import type { MusicReleaseBundle } from './bundled-music-release';
import type { MusicTrack } from './music-types';

export const uploadedMusic: MusicReleaseBundle = bundle as MusicReleaseBundle;

/** Recently added to SarvNema is not necessarily a newly released recording. */
export function newUploadedMusic(now = Date.now()): MusicTrack[] {
  return uploadedMusic.tracks.filter(track => {
    const added = Date.parse(track.addedAt || '');
    return added <= now && now - added < 7 * 86400_000
      && track.sources.some(source => source.available === true);
  });
}

/** Public, content-addressed files need no self-fetch through the media relay.
 * Return a relative URL so the installed app uses its own first-party origin. */
export function uploadedMusicPath(url: string): string | null {
  try {
    const source = new URL(url);
    return source.origin === 'https://sarvnema.ir' && !source.username && !source.password
      && !source.search && !source.hash
      && /^\/media\/music\/uploads\/[a-f0-9]{64}\.mp3$/.test(source.pathname)
      ? source.pathname : null;
  } catch { return null; }
}

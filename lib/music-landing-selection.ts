import type { MusicTrack } from './music-types';

const textKey = (value: string) => value.normalize('NFKC').toLowerCase()
  .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u064b-\u065f\u0670]/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, '');
const recordingKeys = new WeakMap<MusicTrack, string[]>();

/** Exact recording identities only: never merge different singers or a remix
 * with its original. Provider IDs alone miss copies of the same recording. */
export function musicRecordingKeys(track: MusicTrack): string[] {
  const cached = recordingKeys.get(track);
  if (cached) return cached;
  const keys = [track.id, ...(track.idAliases ?? [])].filter(Boolean).map(id => `id:${id}`);
  for (const source of track.sources) {
    try {
      const url = new URL(source.url);
      // Signed queries change; a public file's origin and path do not.
      if (/\.(mp3|m4a|aac|flac|ogg|opus|wav|mp4|webm)$/i.test(url.pathname)) {
        keys.push(`media:${url.origin}${decodeURIComponent(url.pathname)}`);
      }
    } catch { /* Malformed legacy links are not identities. */ }
  }
  const refs = track.artists.length ? track.artists : [track.artist];
  const performers = [refs.map(artist => textKey(artist.name)).sort().join('|'),
    refs.map(artist => textKey(artist.slug)).sort().join('|')].filter(Boolean);
  if (refs.length === 1) performers.push(...(refs[0].aliases ?? []).map(textKey));
  const names = refs.flatMap(artist => [artist.name, artist.slug, ...(artist.aliases ?? [])]);
  for (const raw of [track.title, track.persianTitle]) {
    if (!raw) continue;
    let title = raw.replace(/^دانلود\s+(?:آهنگ|اهنگ|موزیک)\s+(?:جدید\s+)?/u, '').trim();
    const parts = title.split(/\s+[-–—·]\s+/u);
    if (parts.length > 1 && names.some(name => textKey(name) === textKey(parts[0]))) title = parts.slice(1).join(' - ');
    if (parts.length > 1 && names.some(name => textKey(name) === textKey(parts.at(-1)!))) title = parts.slice(0, -1).join(' - ');
    const key = textKey(title);
    if (key.length < 2) continue;
    for (const performer of performers) {
      if (!performer || /^(?:unknown|variousartists|ناشناس|نامشخص)$/.test(performer)) continue;
      keys.push(`recording:${performer}:${key}`);
    }
  }
  const unique = [...new Set(keys)];
  recordingKeys.set(track, unique);
  return unique;
}

/** Request-local ownership, in visual order. Exhausted rails stay empty;
 * there is deliberately no fallback that reuses a song from an earlier rail. */
export function createMusicLandingSelection() {
  const used = new Set<string>();
  return {
    take(candidates: MusicTrack[], limit: number,
      select: (tracks: MusicTrack[], limit: number) => MusicTrack[] = (tracks, size) => tracks.slice(0, size)) {
      const remaining: MusicTrack[] = [];
      const local = new Set<string>();
      for (const track of candidates) {
        const keys = musicRecordingKeys(track);
        if (keys.some(key => used.has(key) || local.has(key))) continue;
        remaining.push(track);
        for (const key of keys) local.add(key);
      }
      const chosen = select(remaining, Math.max(0, limit));
      for (const track of chosen) for (const key of musicRecordingKeys(track)) used.add(key);
      return chosen;
    },
  };
}

import type { MusicTrack } from './music-types';
import { identityKey } from './creator-identities.mjs';

/** Preserve explicit performers in imported compilation titles. */
export function normalizeMusicCredits(track:MusicTrack):MusicTrack {
  if (track.artists.length !== 1 || identityKey(track.artists[0].slug || track.artists[0].name) !== 'various artists') return track;
  const match = track.title.match(/^\s*(.+?)\s+---\s+(.+?)\s*$/u);
  if (!match) return track;
  const names = match[1].split(/\s*;\s*|\s+&\s+|\s+\band\b\s+/iu).map(name=>name.trim()).filter(Boolean);
  if (!names.length) return track;
  const artists = names.map(name=>({name,slug:identityKey(name).replace(/ /g,'-'),sourceUrl:track.sourceUrl,aliases:[]}));
  const title=match[2].trim();
  return {...track,title,persianTitle:track.persianTitle===track.title ? title : track.persianTitle,artist:artists[0],artists};
}

import observations from './data/unavailable-playback-links.json';

/** Only exact URLs observed returning 404/410; never reject a whole publisher,
 * a region-limited 403, or a URL whose newer verification supersedes this check. */
const missing = new Set(observations.links.filter(l=>l.status===404||l.status===410).map(l=>l.url));
export function knownMissingPlaybackLink(link:{url:string;verifiedAt?:string|null}) {
  return missing.has(link.url) && !(Date.parse(link.verifiedAt||'') > Date.parse(observations.checkedAt));
}

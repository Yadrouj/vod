import type { VodLink } from './types';
import { edition, sourcePublisher } from './player-editions';
import { isDonyayeSerial, playbackCodecRisk } from './playback-help';

/** Choose the next real catalog episode, never another quality or a guessed URL. */
export function nextEpisodeIndex(sources: VodLink[], active?: VodLink): number {
  if (!active || !Number.isInteger(active.season) || !Number.isInteger(active.episode)) return -1;
  const later = sources.map((source, index) => ({ source, index }))
    .filter(({source}) => Number.isInteger(source.season) && Number.isInteger(source.episode)
      && source.season! > 0 && source.episode! > 0
      && (source.season! > active.season! || source.season === active.season && source.episode! > active.episode!))
    .sort((a,b) => a.source.season! - b.source.season! || a.source.episode! - b.source.episode!);
  if (!later.length) return -1;
  const first = later[0].source, current = edition(active);
  const score = (source: VodLink) => {
    const candidate = edition(source);
    return Number(candidate.kind !== current.kind) * 1000
      + Number(isDonyayeSerial(source)) * 100
      + playbackCodecRisk(source) * 20
      + Number(candidate.quality !== current.quality) * 10
      + Number(sourcePublisher(source,false) !== sourcePublisher(active,false));
  };
  return later.filter(({source}) => source.season === first.season && source.episode === first.episode)
    .sort((a,b) => score(a.source) - score(b.source))[0].index;
}

export function nearEpisodeEnd(time: number, duration: number, window = 20): boolean {
  return Number.isFinite(time) && Number.isFinite(duration) && duration >= 10
    && time >= Math.max(duration * .8, duration - window) && time <= duration;
}

export const NEXT_EPISODE_PREFETCH_BYTES = 512 * 1024;

/** A bounded HTTP-cache hint, not a full download or a guarantee of gapless play. */
export async function prefetchEpisodePrefix(url: string, signal: AbortSignal, fetcher: typeof fetch = fetch) {
  const target = new URL(url);
  if (!/^https?:$/.test(target.protocol) || target.username || target.password) return false;
  const response = await fetcher(target.href, { signal, credentials: 'omit', cache: 'force-cache',
    headers: { Range: `bytes=0-${NEXT_EPISODE_PREFETCH_BYTES - 1}` } });
  const reader = response.body?.getReader();
  try {
    // Servers ignoring Range must not turn a warmup into a whole-film download.
    if (response.status !== 206 || !/^bytes 0-\d+\/\d+$/.test(response.headers.get('content-range') || '')
      || /text|html|json|xml/i.test(response.headers.get('content-type') || '') || !reader) return false;
    let read = 0;
    while (read < NEXT_EPISODE_PREFETCH_BYTES) {
      const chunk = await reader.read();
      if (chunk.done) break;
      read += chunk.value.byteLength;
    }
    return read > 0;
  } finally { await reader?.cancel().catch(() => {}); }
}

import type { MusicTrack } from './music-types';

export type Mix = { ids: string[]; seconds: number };

export function mixTracks(tracks: MusicTrack[], mix: Mix) {
  const byId = new Map(tracks.map(track => [track.id, track]));
  return [...new Set(mix.ids)].flatMap(id => {
    const track = byId.get(id);
    return track ? [track] : [];
  });
}

export function gains(progress: number, volume: number) {
  const angle = Math.max(0, Math.min(1, progress)) * Math.PI / 2;
  return [volume * Math.cos(angle), volume * Math.sin(angle)];
}

type Controls = {volume:number; muted:boolean; rate:number; toneShift:boolean};

/** Drive the envelopes from media time, not elapsed wall time. This also
 * lets a slow incoming source shorten the overlap instead of fading to silence. */
export function crossfade(outgoing: HTMLMediaElement, incoming: HTMLAudioElement, seconds: number,
  controls: () => Controls, isPromoted: () => boolean) {
  let startedAt: number | null = null;
  let failed = false, waiting = false, pending = false, disposed = false;
  const restore = () => { outgoing.volume = controls().volume; };
  const stop = () => {
    incoming.pause();
    restore();
  };
  const abort = () => { failed = true; stop(); };
  const reset = () => {
    stop();
    startedAt = null;
    if (incoming.currentTime > 0) incoming.currentTime = 0;
  };
  const tick = () => {
    if (disposed || failed || outgoing.ended || outgoing.paused || outgoing.seeking || waiting) return;
    const remaining = outgoing.duration - outgoing.currentTime;
    if (!Number.isFinite(remaining) || remaining <= 0 ||
      remaining > Math.min(seconds, outgoing.duration / 4, incoming.duration / 3)) return;
    if (incoming.error || incoming.ended) return abort();
    if (incoming.readyState < 3) { restore(); return; }
    const {volume, muted, rate, toneShift} = controls();
    incoming.muted = muted;
    if (incoming.playbackRate !== rate) incoming.playbackRate = rate;
    if (incoming.preservesPitch === toneShift) incoming.preservesPitch = !toneShift;
    if (pending) return;
    if (incoming.paused) {
      incoming.volume = 0;
      // Some mobile browsers ignore programmatic volume; never layer two
      // tracks at full volume. The ordinary 'ended' path still advances.
      if (incoming.volume !== 0) return abort();
      pending = true;
      void incoming.play().then(() => {
        pending = false;
        if (disposed || outgoing.paused || waiting) {
          if (!isPromoted() && !outgoing.ended) incoming.pause();
          return;
        }
        tick();
      }, () => { pending = false; if (!disposed && !outgoing.paused && !waiting && !outgoing.seeking) abort(); });
      return;
    }
    startedAt ??= outgoing.currentTime;
    const span = outgoing.duration - startedAt;
    const [a,b] = gains(span > 0 ? 1 - remaining/span : 1, volume);
    outgoing.volume = a;
    incoming.volume = b;
  };
  const pause = () => {
    if (!outgoing.ended) incoming.pause();
    else if (!incoming.paused) incoming.volume = controls().volume;
  };
  const stall = () => { waiting = true; pause(); };
  const resume = () => { waiting = false; tick(); };
  const listeners = { pause, waiting:stall, playing:resume, seeking:reset, error:abort, timeupdate:tick };
  for (const [type,fn] of Object.entries(listeners)) outgoing.addEventListener(type, fn);
  incoming.addEventListener('error',abort);
  const timer = setInterval(tick, 40);
  tick();
  return () => {
    disposed = true;
    clearInterval(timer);
    for (const [type,fn] of Object.entries(listeners)) outgoing.removeEventListener(type, fn);
    incoming.removeEventListener('error',abort);
    restore();
    // Reconciliation can promote this same DOM node to the active deck.
    // Wait until React has assigned the new primary ref before stopping it.
    queueMicrotask(() => { if (!isPromoted()) incoming.pause(); });
  };
}

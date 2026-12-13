import type { MusicTrack } from './music-types';

/** Omit startAfter (or use null) to mix at the end, as with older selections. */
export type Mix = { ids: string[]; seconds: number; startAfter?: number | null };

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
type FadeOptions = {startAfter?:number|null; onComplete?:()=>void};

/** Reserve enough room for the overlap, including on tracks shorter than the timer. */
export function mixTiming(duration: number, seconds: number, startAfter?: number | null, incomingDuration = Infinity) {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(seconds) || seconds <= 0) return null;
  const span = Math.min(seconds, duration / 4, incomingDuration > 0 ? incomingDuration / 3 : Infinity);
  const timed = startAfter != null && Number.isFinite(startAfter) && startAfter > 0;
  return {start: timed ? Math.min(startAfter, duration - span) : duration - span, seconds: span};
}

/** Drive the envelopes from media time, not elapsed wall time. This also
 * lets a slow incoming source shorten the overlap instead of fading to silence. */
export function crossfade(outgoing: HTMLMediaElement, incoming: HTMLAudioElement, seconds: number,
  controls: () => Controls, isPromoted: () => boolean, options: FadeOptions = {}) {
  let startedAt: number | null = null;
  let incomingStartedAt = 0, span = 0, generation = 0;
  let failed = false, waiting = false, incomingWaiting = false, pending = false, disposed = false, completed = false;
  const restore = () => { outgoing.volume = controls().volume; };
  const stop = () => {
    generation += 1;
    incoming.pause();
    incoming.volume = 0;
    restore();
  };
  const abort = () => { if (!disposed && !completed) { failed = true; stop(); } };
  const reset = () => {
    if (disposed || completed) return;
    stop();
    startedAt = null;
    if (incoming.currentTime > 0) incoming.currentTime = 0;
  };
  const tick = () => {
    if (disposed || completed || failed || outgoing.ended || outgoing.paused || outgoing.seeking || waiting) return;
    const timing = mixTiming(outgoing.duration, seconds, options.startAfter, incoming.duration);
    if (!timing || outgoing.currentTime < timing.start || outgoing.currentTime >= outgoing.duration) return;
    if (incoming.error || incoming.ended) return abort();
    if (incomingWaiting || incoming.seeking || incoming.readyState < 3) {
      restore();
      incoming.volume = 0;
      startedAt = null;
      return;
    }
    const {volume, muted, rate, toneShift} = controls();
    incoming.muted = muted;
    if (incoming.playbackRate !== rate) incoming.playbackRate = rate;
    if (incoming.preservesPitch === toneShift) incoming.preservesPitch = !toneShift;
    if (pending) return;
    if (incoming.paused) {
      restore();
      incoming.volume = 0;
      // Some mobile browsers ignore programmatic volume; never layer two
      // tracks at full volume. The ordinary 'ended' path still advances.
      if (incoming.volume !== 0) return abort();
      pending = true;
      const attempt = generation;
      void incoming.play().then(() => {
        pending = false;
        if (disposed || attempt !== generation || outgoing.paused || outgoing.seeking || waiting || incomingWaiting) {
          if (!isPromoted()) incoming.pause();
          return;
        }
        tick();
      }, () => { pending = false; if (!disposed && attempt === generation && !outgoing.paused && !waiting && !outgoing.seeking) abort(); });
      return;
    }
    if (startedAt == null) {
      startedAt = outgoing.currentTime;
      incomingStartedAt = incoming.currentTime;
      span = Math.min(timing.seconds, outgoing.duration - startedAt);
    }
    // Neither a stalled incoming deck nor a seek may finish a timed handoff.
    const elapsed = Math.min(outgoing.currentTime - startedAt, incoming.currentTime - incomingStartedAt);
    const progress = span > 0 ? elapsed / span : 1;
    const [a,b] = gains(progress, volume);
    outgoing.volume = a;
    incoming.volume = b;
    if (progress >= 1 && options.startAfter != null && Number.isFinite(options.startAfter) && options.startAfter > 0 && options.onComplete) {
      completed = true;
      options.onComplete();
    }
  };
  const pause = () => {
    // Completing a timed handoff pauses the outgoing deck, not the promoted one.
    if (disposed || completed) return;
    generation += 1;
    if (!outgoing.ended) incoming.pause();
    else if (!incoming.paused) incoming.volume = controls().volume;
  };
  const stall = () => { if (disposed || completed) return; waiting = true; startedAt = null; stop(); };
  const incomingStall = () => { incomingWaiting = true; startedAt = null; restore(); incoming.volume = 0; };
  const incomingResume = () => { incomingWaiting = false; tick(); };
  const resume = () => { waiting = false; tick(); };
  // A network stall with ample decoded data is not a playback stall.
  const listeners = { pause, waiting:stall, stalled:()=>{if(outgoing.readyState < 3)stall();}, playing:resume, seeking:reset, seeked:tick, error:abort, timeupdate:tick };
  const incomingListeners = {error:abort, waiting:incomingStall, stalled:()=>{if(incoming.readyState < 3)incomingStall();}, playing:incomingResume, canplay:incomingResume};
  for (const [type,fn] of Object.entries(listeners)) outgoing.addEventListener(type, fn);
  for (const [type,fn] of Object.entries(incomingListeners)) incoming.addEventListener(type, fn);
  const timer = setInterval(tick, 40);
  tick();
  return () => {
    disposed = true;
    generation += 1;
    clearInterval(timer);
    for (const [type,fn] of Object.entries(listeners)) outgoing.removeEventListener(type, fn);
    for (const [type,fn] of Object.entries(incomingListeners)) incoming.removeEventListener(type, fn);
    restore();
    // Reconciliation can promote this same DOM node to the active deck.
    // Wait until React has assigned the new primary ref before stopping it.
    queueMicrotask(() => { if (!isPromoted()) incoming.pause(); });
  };
}

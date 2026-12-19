import type { MusicTrack } from './music-types';

/** Omit startAfter (or use null) to mix at the end, as with older selections. */
export type FadeCurve = 'equal' | 'linear' | 'smooth';
export type BeatGrid = { bpm: number; offset: number };
export type Mix = { ids: string[]; seconds: number; startAfter?: number | null; finishAt?: number | null; cueIn?: number; curve?: FadeCurve; beatmatch?: boolean; beats?: Record<string, BeatGrid> };
export type LoopRegion = { id: string; start: number; end: number };
export type DeckSettings = { level: number; bass: number; mid: number; treble: number };
export const flatDeck: DeckSettings = { level: 1, bass: 0, mid: 0, treble: 0 };
export const neutralMixer = { a: flatDeck, b: flatDeck, fader: null as number | null };
export type LiveMixer = typeof neutralMixer;

export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
function matchedBeatRatio(outgoing?: BeatGrid, incoming?: BeatGrid) {
  if (!outgoing || !incoming || !validBpm(outgoing.bpm) || !validBpm(incoming.bpm)) return null;
  const raw = outgoing.bpm / incoming.bpm;
  // Accept half/double-time interpretations without extreme time stretching.
  const ratio = [raw, raw * 2, raw / 2].sort((a, b) => Math.abs(1 - a) - Math.abs(1 - b))[0];
  return ratio >= .84 && ratio <= 1.18 ? ratio : null;
}
export function beatRatio(outgoing?: BeatGrid, incoming?: BeatGrid) { return matchedBeatRatio(outgoing,incoming) ?? 1; }
export function validBpm(bpm: number) { return Number.isFinite(bpm) && bpm >= 55 && bpm <= 220; }
export function nextBeat(time: number, grid?: BeatGrid) {
  if (!grid || !validBpm(grid.bpm) || !Number.isFinite(grid.offset)) return time;
  const step = 60 / grid.bpm;
  return Math.max(time, grid.offset + Math.ceil((time - grid.offset) / step - 1e-7) * step);
}
export function loopTarget(time: number, start: number, end: number, duration: number) {
  return Number.isFinite(duration) && start >= 0 && end - start >= .5 && end <= duration && time >= end ? start : null;
}

export function mixTracks(tracks: MusicTrack[], mix: Mix) {
  const byId = new Map(tracks.map(track => [track.id, track]));
  return [...new Set(mix.ids)].flatMap(id => {
    const track = byId.get(id);
    return track ? [track] : [];
  });
}

export function gains(progress: number, volume: number, curve: FadeCurve = 'equal') {
  const p = clamp(progress, 0, 1);
  if (curve === 'linear') return [volume * (1 - p), volume * p];
  const angle = (curve === 'smooth' ? p * p * (3 - 2 * p) : p) * Math.PI / 2;
  return [volume * Math.cos(angle), volume * Math.sin(angle)];
}

type Controls = {volume:number; muted:boolean; rate:number; toneShift:boolean};
type FadeOptions = {
  startAfter?:number|null; finishAt?:number|null; cueIn?:number; curve?:FadeCurve;
  grid?:()=>{outgoing?:BeatGrid;incoming?:BeatGrid}; live?:()=>LiveMixer;
  level?:(deck:HTMLMediaElement,volume:number)=>boolean; onComplete?:()=>void;
};

/** Reserve enough room for the overlap, including on tracks shorter than the timer. */
export function mixTiming(duration: number, seconds: number, startAfter?: number | null, incomingDuration = Infinity, finishAt?: number | null) {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(seconds) || seconds <= 0) return null;
  const timed = startAfter != null && Number.isFinite(startAfter) && startAfter > 0;
  const finish = finishAt != null && Number.isFinite(finishAt) && finishAt > 0 ? Math.min(finishAt, duration) : null;
  const limit = finish ?? duration;
  const desired = finish && timed && finish > startAfter ? finish - startAfter : seconds;
  const explicit = Boolean(finish && timed && finish > startAfter && finishAt === finish);
  const span = Math.min(desired, explicit ? limit : limit / 4,
    incomingDuration >= 0 ? explicit ? Math.max(0, incomingDuration - .3) : incomingDuration / 3 : Infinity);
  if (span <= 0) return null;
  return {start: finish ? limit - span : timed ? Math.min(startAfter, limit - span) : limit - span, seconds: span};
}

export function mixWindow(duration: number, incomingDuration: number, seconds: number, options: FadeOptions, grid = options.grid?.()) {
  const match = matchedBeatRatio(grid?.outgoing, grid?.incoming);
  const locked = match == null ? undefined : grid;
  const cue = Number.isFinite(incomingDuration)
    ? Math.min(nextBeat(Math.max(0, options.cueIn ?? 0), locked?.incoming), Math.max(0, incomingDuration - 1))
    : nextBeat(Math.max(0, options.cueIn ?? 0), locked?.incoming);
  const ratio = match ?? 1;
  const timing = mixTiming(duration, seconds, options.startAfter, (incomingDuration - cue) / ratio, options.finishAt);
  if (!timing) return null;
  const end = timing.start + timing.seconds;
  // Snap forward while leaving half a second or more for the transition.
  const aligned = nextBeat(timing.start, locked?.outgoing);
  const start = aligned <= end - .5 ? aligned : timing.start;
  return {start, end, seconds: end - start, cue, ratio};
}

/** Drive the envelopes from media time, not elapsed wall time. This also
 * lets a slow incoming source shorten the overlap instead of fading to silence. */
export function crossfade(outgoing: HTMLMediaElement, incoming: HTMLAudioElement, seconds: number,
  controls: () => Controls, isPromoted: () => boolean, options: FadeOptions = {}) {
  let startedAt: number | null = null;
  let incomingStartedAt = 0, span = 0, generation = 0;
  let failed = false, waiting = false, incomingWaiting = false, pending = false, disposed = false, completed = false;
  const level = (deck: HTMLMediaElement, value: number) => {
    if (options.level?.(deck, value)) return true;
    deck.volume = clamp(value, 0, 1);
    return value !== 0 || deck.volume === 0;
  };
  const restore = () => { level(outgoing, controls().volume * (options.live?.().a.level ?? 1)); };
  const stop = () => {
    generation += 1;
    incoming.pause();
    level(incoming, 0);
    restore();
  };
  const abort = () => { if (!disposed && !completed) { failed = true; stop(); } };
  const reset = () => {
    if (disposed || completed) return;
    stop();
    startedAt = null;
    if (incoming.currentTime > 0 && incoming.readyState > 0) incoming.currentTime = 0;
  };
  let preparedCue: number | null = null, ratio = 1;
  let lockedGrid: ReturnType<NonNullable<FadeOptions['grid']>> | undefined;
  const resetCue = () => { preparedCue = null; lockedGrid = undefined; reset(); };
  const tick = () => {
    if (disposed || completed || failed || outgoing.ended || outgoing.paused || outgoing.seeking || waiting) return;
    const grid = lockedGrid ?? options.grid?.();
    const timing = mixWindow(outgoing.duration, incoming.duration, seconds, options, grid);
    if (!timing) return;
    if (preparedCue !== timing.cue && incoming.paused && startedAt == null && incoming.readyState > 0 && !incoming.seeking && !incoming.error) {
      preparedCue = timing.cue;
      if (Math.abs(incoming.currentTime - timing.cue) > .04) incoming.currentTime = timing.cue;
    }
    if (outgoing.currentTime < timing.start || outgoing.currentTime >= outgoing.duration) return;
    if (startedAt == null && options.finishAt != null && outgoing.currentTime >= timing.end - .15 && options.live?.().fader == null) return;
    if (incoming.error || incoming.ended) return abort();
    if (incomingWaiting || incoming.seeking || incoming.readyState < 3) {
      restore();
      level(incoming, 0);
      startedAt = null;
      return;
    }
    const {volume, muted, rate, toneShift} = controls();
    incoming.muted = muted;
    if (startedAt == null) ratio = timing.ratio;
    if (incoming.playbackRate !== rate * ratio) incoming.playbackRate = rate * ratio;
    const preserve = ratio !== 1 || !toneShift;
    if (incoming.preservesPitch !== preserve) incoming.preservesPitch = preserve;
    if (pending) return;
    if (incoming.paused) {
      restore();
      // Some mobile browsers ignore programmatic volume; never layer two
      // tracks at full volume. The ordinary 'ended' path still advances.
      if (!level(incoming, 0)) return abort();
      pending = true;
      lockedGrid = grid;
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
      span = Math.min(timing.seconds, (options.finishAt != null ? timing.end : outgoing.duration) - startedAt);
    }
    // Neither a stalled incoming deck nor a seek may finish a timed handoff.
    const elapsed = Math.min(outgoing.currentTime - startedAt, (incoming.currentTime - incomingStartedAt) / ratio);
    const progress = span > 0 ? elapsed / span : 1;
    const live = options.live?.();
    const [a,b] = gains(live?.fader ?? progress, volume, options.curve);
    level(outgoing, a * (live?.a.level ?? 1));
    level(incoming, b * (live?.b.level ?? 1));
    const timed = (options.startAfter ?? 0) > 0 || (options.finishAt ?? 0) > 0;
    if ((live?.fader != null ? live.fader >= 1 : progress >= 1 && timed) && options.onComplete) {
      completed = true;
      options.onComplete();
    }
  };
  const pause = () => {
    // Completing a timed handoff pauses the outgoing deck, not the promoted one.
    if (disposed || completed) return;
    generation += 1;
    if (!outgoing.ended) incoming.pause();
    else if (!incoming.paused) level(incoming, controls().volume * (options.live?.().b.level ?? 1));
  };
  const stall = () => { if (disposed || completed) return; waiting = true; startedAt = null; stop(); };
  const incomingStall = () => { incomingWaiting = true; startedAt = null; restore(); level(incoming, 0); };
  const incomingResume = () => { incomingWaiting = false; tick(); };
  const resume = () => { waiting = false; tick(); };
  // A network stall with ample decoded data is not a playback stall.
  const listeners = { pause, waiting:stall, stalled:()=>{if(outgoing.readyState < 3)stall();}, playing:resume, seeking:resetCue, seeked:tick, error:abort, timeupdate:tick };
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

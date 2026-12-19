import { clamp, validBpm, type BeatGrid, type DeckSettings } from './music-automix';

type DeckGraph = { source: MediaElementAudioSourceNode; effects: BiquadFilterNode[]; gain: GainNode };

/** Lazy: plain playback and the simple crossfade never open an AudioContext. */
export class DjAudio {
  private context: AudioContext | null = null;
  private master: DynamicsCompressorNode | null = null;
  private decks = new WeakMap<HTMLMediaElement, DeckGraph>();

  async unlock() {
    try {
      const Context = window.AudioContext ?? (window as Window & {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
      if (!Context) return false;
      this.context ??= new Context();
      await this.context.resume();
      return this.context.state === 'running';
    } catch { return false; }
  }

  attach(player: HTMLMediaElement) {
    const context = this.context;
    if (this.decks.has(player)) return true;
    if (!context || context.state !== 'running' || !player.src || new URL(player.src).origin !== location.origin) return false;
    try {
      if (!this.master) {
        this.master = context.createDynamicsCompressor();
        this.master.threshold.value = -5;
        this.master.knee.value = 6;
        this.master.ratio.value = 12;
        this.master.connect(context.destination);
      }
      const gain = context.createGain();
      gain.gain.value = player.muted ? 0 : player.volume;
      const effects = (['lowshelf', 'peaking', 'highshelf'] as const).map((type, i) => {
        const filter = context.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = [180, 1100, 4500][i];
        return filter;
      });
      effects[0].connect(effects[1]);
      effects[1].connect(effects[2]);
      effects[2].connect(gain);
      gain.connect(this.master);
      let source;
      try { source = context.createMediaElementSource(player); }
      catch (error) { gain.disconnect(); throw error; }
      source.connect(effects[0]);
      this.decks.set(player, { source, effects, gain });
      player.volume = 1;
      return true;
    } catch { return false; }
  }

  level(player: HTMLMediaElement, volume: number) {
    const graph = this.decks.get(player);
    if (!graph || !this.context) return false;
    graph.gain.gain.setTargetAtTime(player.muted ? 0 : clamp(volume, 0, 1), this.context.currentTime, .012);
    return true;
  }

  eq(player: HTMLMediaElement, deck: DeckSettings) {
    const graph = this.decks.get(player);
    if (!graph || !this.context) return;
    const now = this.context.currentTime;
    [deck.bass, deck.mid, deck.treble].forEach((db, i) => graph.effects[i].gain.setTargetAtTime(clamp(db, -18, 9), now, .025));
  }

  release(player: HTMLMediaElement) {
    const graph = this.decks.get(player);
    if (!graph) return;
    graph.source.disconnect();
    graph.effects.forEach(effect => effect.disconnect());
    graph.gain.disconnect();
    this.decks.delete(player);
  }

  close() { void this.context?.close().catch(() => {}); }
}

/** Estimate a steady beat grid from an onset envelope. Weak/irregular beats
 * return null instead of applying a speculative speed change. */
export function estimateBeatGrid(pcm: Float32Array, sampleRate: number): BeatGrid | null {
  const stride = Math.round(sampleRate * .01);
  const frames = Math.min(Math.floor(pcm.length / stride), 3600);
  if (frames < 700) return null;
  const onset = new Float32Array(frames);
  let last = 0;
  for (let i = 0; i < frames; i++) {
    let power = 0;
    for (let j = i * stride; j < (i + 1) * stride; j += 2) power += pcm[j] * pcm[j];
    const energy = Math.log1p(120 * Math.sqrt(2 * power / stride));
    onset[i] = i === 0 ? 0 : Math.max(0, energy - last);
    last = energy;
  }
  function score(lag: number) {
    let dot = 0, a = 0, b = 0;
    for (let i = lag; i < frames; i++) {
      dot += onset[i] * onset[i - lag];
      a += onset[i] ** 2; b += onset[i - lag] ** 2;
    }
    return a && b ? dot / Math.sqrt(a * b) : 0;
  }
  let best = 0, lag = 0;
  for (let step = 31; step <= 96; step++) {
    const value = score(step) + .35 * score(step * 2);
    if (value > best) { best = value; lag = step; }
  }
  if (best < .46 || !lag) return null;
  const phases = new Float32Array(lag);
  onset.forEach((value, i) => { phases[i % lag] += value; });
  const offset = phases.indexOf(Math.max(...phases)) * stride / sampleRate;
  const bpm = Math.round(60 * sampleRate / (lag * stride) * 10) / 10;
  return validBpm(bpm) ? {bpm, offset} : null;
}

export async function analyzeBeatSample(url: string, signal: AbortSignal): Promise<BeatGrid | null> {
  const cap = 768 * 1024;
  const context = new OfflineAudioContext(1, 1, 12000);
  const response = await fetch(url, { headers: { Range: `bytes=0-${cap - 1}` }, signal });
  if (!response.ok || !response.body) return null;
  const reader = response.body.getReader();
  const bytes = new Uint8Array(cap);
  let size = 0;
  try {
    while (size < cap) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, cap - size);
      bytes.set(chunk, size); size += chunk.length;
    }
  } finally { void reader.cancel().catch(() => {}); }
  if (!size || signal.aborted) return null;
  const audio = await context.decodeAudioData(bytes.buffer.slice(0, size));
  return signal.aborted ? null : estimateBeatGrid(audio.getChannelData(0), audio.sampleRate);
}

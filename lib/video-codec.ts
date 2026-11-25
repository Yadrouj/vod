import { releaseKind, qualityScore } from './release-options';

type Source = { url: string; fileName?: string | null; release?: string | null; group?: string; label?: string; quality?: string | null; season?: number | null; episode?: number | null };
type Probe = Pick<HTMLMediaElement, 'canPlayType'>;

/** Filename hints, not a claim that the entire remote file was inspected. */
export function videoCodecHint(source: Source) {
  let text = [source.url.split(/[?#]/)[0], source.fileName, source.release].join(' ');
  try { text = decodeURIComponent(text); } catch { /* Keep malformed legacy names usable. */ }
  const hevc = /(?:^|[\W_])(?:x265|h[. _-]?265|hevc)(?:[\W_]|$)/i.test(text);
  const tenBit = /(?:^|[\W_])(?:10[. _-]?bit|hi10p)(?:[\W_]|$)/i.test(text);
  const avc = /(?:^|[\W_])(?:x264|h[. _-]?264|avc)(?:[\W_]|$)/i.test(text);
  return { hevc, tenBit, avc, penalty: tenBit ? 3 : hevc ? 2 : 0,
    label: hevc ? `HEVC / H.265${tenBit ? ' · 10-bit' : ''}` : tenBit ? '10-bit' : avc ? 'H.264 / AVC' : null };
}

/** A positive answer is only a hint; real video frames still must be checked. */
export function unsupportedVideoCodec(source: Source, probe: Probe | null) {
  if (!probe) return false;
  const hint = videoCodecHint(source);
  const codec = hint.hevc ? hint.tenBit ? 'hvc1.2.4.L153.B0' : 'hvc1.1.6.L123.B0'
    : hint.tenBit && hint.avc ? 'avc1.6E0033' : null;
  try { return codec !== null && probe.canPlayType(`video/mp4; codecs="${codec}"`) === ''; }
  catch { return false; }
}

export function sameVideoEdition(a: Source, b: Source) {
  const kind = (source: Source) => releaseKind(source.group || source.label || source.fileName || source.url);
  return kind(a) === kind(b);
}

export function compatibleCodecAlternative<T extends Source>(sources: T[], preferred: number, probe: Probe | null) {
  const active = sources[preferred];
  if (!active || !unsupportedVideoCodec(active, probe)) return preferred;
  const wanted = qualityScore(active.quality ?? active.url);
  const next = sources.map((source, index) => ({ source, index }))
    .filter(({source}) => source.url !== active.url && (source.season ?? null) === (active.season ?? null)
      && (source.episode ?? null) === (active.episode ?? null) && sameVideoEdition(active, source)
      && !unsupportedVideoCodec(source, probe) && videoCodecHint(source).penalty < videoCodecHint(active).penalty)
    .sort((a,b) => videoCodecHint(a.source).penalty - videoCodecHint(b.source).penalty
      || Math.abs(qualityScore(a.source.quality ?? a.source.url)-wanted)-Math.abs(qualityScore(b.source.quality ?? b.source.url)-wanted));
  return next[0]?.index ?? preferred;
}

export type VideoFrameObservation = {
  wallMs: number; advancedSeconds: number; width: number; height: number; framesAdvanced: number | null;
};
/** Called only while visible, actually playing, buffered and not seeking.
 * Pixel color is never inspected: a legitimate black intro is still video. */
export function missingVideoFrames(sample: VideoFrameObservation) {
  if (sample.advancedSeconds < 2) return false;
  if (!sample.width || !sample.height) return sample.wallMs >= 4000;
  return sample.framesAdvanced === 0 && sample.wallMs >= 8000;
}

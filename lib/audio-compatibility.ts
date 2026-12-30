import { usesDolbyDigitalPlus } from './playback-help';

export const playerCodecVersion = '0.8.21';

type AudioSample = Pick<HTMLMediaElement, 'currentTime' | 'duration' | 'readyState' | 'volume' | 'muted'>
  & { webkitAudioDecodedByteCount?: number };

// Count encoded data the browser actually decoded, never waveform amplitude.
// A quiet scene still consumes audio packets. An absent or permanently zero
// counter gives no evidence of a midstream dropout (common across origins).
export function observeAudioProgress() {
  let baseline: { bytes: number; position: number; at: number } | undefined;
  const reset = () => { baseline = undefined; };
  function stalled(video: AudioSample, now: number) {
    const bytes = video.webkitAudioDecodedByteCount;
    const position = video.currentTime;
    if (!bytes || bytes < 0 || !Number.isFinite(bytes) || video.muted || !video.volume ||
        video.readyState < 3 || video.duration - position < 3) {
      reset();
      return false;
    }
    if (!baseline || baseline.bytes !== bytes || position < baseline.position) {
      baseline = { bytes, position, at: now };
      return false;
    }
    return now - baseline.at >= 10_000 && position - baseline.position >= 10;
  }
  return { reset, stalled };
}

// This publisher exposes range requests and length to cross-origin clients.
// A normal <video> source alone does not imply cross-origin fetch support.
export function needsAacPlayback(url?: string) {
  return Boolean(url && /^https:\/\/dl5\.sermoviedown\.pw\/Series\/2026\/Harry\.Potter\/S1\/(?:1080HD|720x265)\/Harry\.Potter\.[\w.-]+\.mkv$/.test(url)
    && usesDolbyDigitalPlus({ url }));
}

export async function movieLength(url: string, signal: AbortSignal) {
  const response = await fetch(url, { method: 'HEAD', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal });
  const size = Number(response.headers.get('content-length'));
  if (response.status !== 200 || !Number.isSafeInteger(size) || size < 1024) throw Error('Missing media length');
  return size;
}

function validateRange(offset: number, size: number) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(size) || size < 0 || size > 8 * 1024 * 1024) {
    throw Error('Invalid media range');
  }
}

// Reject a host ignoring Range before it can send the entire film.
export async function readMovieRange(url: string, length: number, offset: number, size: number, signal: AbortSignal) {
  validateRange(offset, size);
  if (offset >= length || !size) return new ArrayBuffer(0);
  const end = Math.min(offset + size, length) - 1;
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    headers: { Range: 'bytes=' + offset + '-' + end }, signal });
  const range = res.headers.get('content-range');
  if (res.status !== 206 || Number(res.headers.get('content-length')) !== end - offset + 1
      || (range && range !== 'bytes ' + offset + '-' + end + '/' + length)) {
    await res.body?.cancel();
    throw Error('Unexpected media range');
  }
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength !== end - offset + 1) throw Error('Short media range');
  return bytes;
}

// The demuxer asks for overlapping, variably sized packets. Read fixed windows
// so the browser never downloads a prefetched packet again just because the
// next frame crossed a boundary. A seek gets a new reader and aborts this one.
export function createMovieReader(url: string, length: number, signal: AbortSignal) {
  const block = 256 * 1024;
  const windows = new Map<number, Promise<ArrayBuffer | undefined>>();
  function schedule(start: number) {
    if (!windows.has(start) && start < length) {
      windows.set(start, readMovieRange(url, length, start, block, signal).catch(() => undefined));
    }
  }
  return async (offset: number, size: number) => {
    validateRange(offset, size);
    const end = Math.min(offset + size, length);
    if (end <= offset) return new ArrayBuffer(0);
    // The worker takes ownership of its buffer. Keep cached bytes independent.
    const result = new Uint8Array(end - offset);
    for (let pos = offset; pos < end;) {
      signal.throwIfAborted();
      const base = Math.floor(pos / block) * block;
      for (const start of windows.keys()) {
        if (start < base || start > base + 2 * block) windows.delete(start);
      }
      schedule(base);
      if (offset > 0) {
        schedule(base + block);
        schedule(base + 2 * block);
      }
      let bytes = await windows.get(base);
      if (!bytes) {
        signal.throwIfAborted();
        bytes = await readMovieRange(url, length, base, block, signal);
        windows.set(base, Promise.resolve(bytes));
      }
      const count = Math.min(end - pos, base + bytes.byteLength - pos);
      result.set(new Uint8Array(bytes, pos - base, count), pos - offset);
      pos += count;
    }
    return result.buffer;
  };
}

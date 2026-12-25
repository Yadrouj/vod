import { makeRemuxer } from 'libav-wasm';
import { movieLength, playerCodecVersion, createMovieReader } from './audio-compatibility';

type Session = Awaited<ReturnType<typeof makeRemuxer>>;

function secondsAhead(video: HTMLVideoElement) {
  const { currentTime, buffered } = video;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime + .08 && currentTime < buffered.end(i)) return buffered.end(i) - currentTime;
  }
  return 0;
}

function update(buffer: SourceBuffer, write: () => void, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const done = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(Error('Media buffer interrupted')); };
    function cleanup() {
      buffer.removeEventListener('updateend', done);
      buffer.removeEventListener('error', fail);
      signal.removeEventListener('abort', fail);
    }
    if (signal.aborted) return fail();
    buffer.addEventListener('updateend', done);
    buffer.addEventListener('error', fail);
    signal.addEventListener('abort', fail);
    try { write(); } catch (error) { cleanup(); reject(error); }
  });
}

// Keep the original encoded picture and convert the interleaved Dolby track
// to AAC in a dedicated worker. Only the selected movie enters this path.
export function playWithAac(video: HTMLVideoElement, url: string, onFailure: () => void) {
  const controller = new AbortController();
  const { signal } = controller;
  const managed = (window as Window & { ManagedMediaSource?: typeof MediaSource }).ManagedMediaSource;
  const Media = window.MediaSource || managed;
  if (!Media || !window.Worker || !window.WebAssembly) throw Error('MediaSource unavailable');
  if (Media === managed) video.disableRemotePlayback = true;
  const stream = new Media();
  const blob = URL.createObjectURL(stream);
  let session: Session | undefined;
  let pendingSeek: number | undefined;
  let loading = false;
  let atEnd = false;
  let stopped = false;
  let readSignal = new AbortController();
  let watchdog = setTimeout(failed, 32_000);

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(watchdog);
    controller.abort();
    readSignal.abort();
    if (session) void session.destroy().catch(() => session?.worker.terminate());
    URL.revokeObjectURL(blob);
    if (video.getAttribute('src') === blob) {
      video.removeAttribute('src');
      video.load();
    }
  }
  function failed() {
    if (stopped) return;
    onFailure();
    stop();
  }

  async function start() {
    const length = await movieLength(url, signal);
    if (stopped) return;
    const root = new URL('/player-codecs/' + playerCodecVersion + '/', window.location.origin).href;
    const block = 128 * 1024;
    let reader = createMovieReader(url, length, readSignal.signal);
    const range = async (offset: number, size: number) => {
      clearTimeout(watchdog);
      watchdog = setTimeout(failed, 32_000);
      try { return await reader(offset, size); }
      finally { clearTimeout(watchdog); }
    };
    const decoder = await makeRemuxer({
      length, publicPath: root, workerUrl: root + 'worker.js', workerOptions: { type: 'module' },
      bufferSize: block, audioCodecs: ['aac'], read: range,
    });
    if (stopped) { await decoder.destroy(); return; }
    session = decoder;
    decoder.worker.addEventListener('error', failed, { signal });
    const init = await decoder.init();
    if (stopped) return;
    const { videoMimeType, audioMimeType } = init.info.output;
    const duration = init.videoInfo.duration || init.info.input.duration;
    const mime = 'video/mp4; codecs="' + videoMimeType + ',' + audioMimeType + '"';
    if (!init.hasAudio || !audioMimeType.startsWith('mp4a') || !(duration > 0) || !Number.isFinite(duration)
        || !Media.isTypeSupported(mime)) throw Error('Incompatible stream');
    const buffer = stream.addSourceBuffer(mime);
    stream.duration = duration;
    buffer.timestampOffset = init.timestampOffset;
    await update(buffer, () => buffer.appendBuffer(init.data), signal);
    if (stopped) return;
    clearTimeout(watchdog);

    // Only one demux/read/append may be in flight. A seek supersedes an
    // outstanding read, even when the user drags the slider several times.
    async function fill() {
      if (loading || stopped || (atEnd && pendingSeek === undefined)) return;
      loading = true;
      try {
        while (!stopped) {
          const target = pendingSeek;
          pendingSeek = undefined;
          if (target === undefined && secondsAhead(video) >= (video.paused ? 3 : 22)) break;
          if (target !== undefined) {
            atEnd = false;
            if (buffer.buffered.length) await update(buffer, () => buffer.remove(0, Infinity), signal);
          } else if (buffer.buffered.length && video.currentTime - buffer.buffered.start(0) > 25) {
            await update(buffer, () => buffer.remove(0, video.currentTime - 12), signal);
          }
          if (stopped || pendingSeek !== undefined) continue;
          const chunk = await (target === undefined ? decoder.read() : decoder.seek(target));
          if (stopped || pendingSeek !== undefined || chunk.cancelled) continue;
          if (chunk.data.byteLength) await update(buffer, () => buffer.appendBuffer(chunk.data), signal);
          if (chunk.finished && !stopped && pendingSeek === undefined) {
            atEnd = true;
            if (stream.readyState === 'open') stream.endOfStream();
            break;
          }
        }
      } catch {
        if (pendingSeek === undefined) failed();
      } finally {
        loading = false;
        if (!stopped && pendingSeek !== undefined) void fill();
      }
    }
    const seek = () => {
      if (secondsAhead(video) > 0 && pendingSeek === undefined) return;
      pendingSeek = video.currentTime;
      readSignal.abort();
      readSignal = new AbortController();
      reader = createMovieReader(url, length, readSignal.signal);
      void fill();
    };
    video.addEventListener('seeking', seek, { signal });
    for (const event of ['timeupdate', 'play', 'waiting']) video.addEventListener(event, fill, { signal });
    if (video.currentTime > 0) seek();
    else await fill();
  }
  stream.addEventListener('sourceopen', () => { void start().catch(failed); }, { once: true, signal });
  video.src = blob;
  return stop;
}

// Evaluated only in the trusted top-level WebView. No native JS interface.
(() => {
  const tracks = () => Array.from(document.querySelectorAll('.music-player-audio audio[data-analytics-media=audio]'));
  return {
    capture() {
      const all = tracks();
      // Some WebViews pause audio as the display turns off, before Activity.onPause
      // receives its final snapshot. Remember only playback that actually started.
      for (const m of all) {
        if (m.__sarvObserved) continue;
        m.__sarvObserved = true;
        const sample = () => {
          if (Number.isFinite(m.currentTime) && !m.seeking && (!document.hidden || m.currentTime > 0)) {
            m.__sarvClock = { src: m.currentSrc, time: m.currentTime };
          }
        };
        const remember = () => { m.__sarvPlayingSrc = m.currentSrc; sample(); };
        const forget = () => { m.__sarvPlayingSrc = ''; m.__sarvClock = null; };
        if (!m.paused && !m.ended) remember();
        m.addEventListener('playing', remember);
        m.addEventListener('timeupdate', sample);
        m.addEventListener('seeking', () => { if (!document.hidden) m.__sarvClock = null; });
        m.addEventListener('seeked', sample);
        m.addEventListener('pause', () => { if (!document.hidden) forget(); });
        m.addEventListener('emptied', forget);
        m.addEventListener('ended', forget);
        // Explicit lock-screen/share-sheet pause is not an OS interruption.
        m.addEventListener('sarvnema:music-intent', event => { if (event.detail?.playing === false) forget(); });
      }
      const a = all.find(m => !m.paused && !m.ended && m.currentSrc) ||
        (document.hidden && all.find(m => !m.ended && m.currentSrc && m.__sarvPlayingSrc === m.currentSrc));
      if (!a) return null;
      // Some renderers report zero briefly on screen-off. Never use the clock
      // of a different source or override an intentional foreground rewind.
      const clock = a.__sarvClock;
      const position = document.hidden && !(a.currentTime > 0) && clock?.src === a.currentSrc
        ? clock.time : a.currentTime;
      if (!Number.isFinite(position) || position < 0) return null;
      const m = navigator.mediaSession?.metadata;
      return JSON.stringify({ id: (a.dataset.analyticsId || '').replace(/^music:/, ''),
        queue: a.dataset.nativeQueue || '[]', repeat: a.dataset.nativeRepeat || 'off', shuffle: a.dataset.nativeShuffle === 'true',
        url: a.currentSrc, position, rate: a.playbackRate, gain: a.muted ? 0 : a.volume,
        title: m ? m.title : document.title, artist: m ? m.artist : '' });
    },
    restore(id, token, position, playing, completed) {
      const all = tracks(), a = all.find(m => m.dataset.analyticsId === 'music:' + id);
      if (!a) {
        if (all.some(m => !m.paused && !m.ended)) return true; // Listener chose a different track.
        if (all.length) window.dispatchEvent(new CustomEvent('sarvnema:native-resume', { detail: { id } }));
        return false;
      }
      if (completed) {
        a.pause();
        a.__sarvPlayingSrc = '';
        a.__sarvClock = null;
        if (a.readyState >= 1) a.currentTime = 0;
        return true;
      }
      if (a.readyState < 2) return false;
      const previous = a.__sarvHandoff;
      if (previous && previous.token === token) {
        if (previous.ok && (!a.paused || !playing)) return true;
        if (previous.failed && !a.paused) return true; // Manual foreground play after rejection.
        if (!previous.failed || playing && Date.now() < previous.retryAt) return false;
      }
      a.currentTime = position;
      if (!playing) { a.pause(); return true; }
      const job = a.__sarvHandoff = { token };
      a.play().then(() => { job.ok = true; }, () => { job.failed = true; job.retryAt = Date.now() + 3000; });
      return false; // evaluateJavascript doesn't await promises. A later poll acknowledges play.
    }
  };
})()

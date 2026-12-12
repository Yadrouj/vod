/** Keep the OS transport in sync without polling or pausing a hidden document. */
export function attachMusicLockScreen(player: HTMLMediaElement, device: Navigator) {
  const session = device.mediaSession;
  const audio = (device as Navigator & { audioSession?: { type: string } }).audioSession;
  const previous = audio?.type;
  let claimed = false;
  const sync = () => {
    if (!player.paused && !player.ended && audio && !claimed && audio.type !== 'play-and-record') {
      try { audio.type = 'playback'; claimed = true; } catch { /* Optional on Safari. */ }
    }
    if (!session) return;
    session.playbackState = player.paused || player.ended ? 'paused' : 'playing';
    const { duration, currentTime, playbackRate } = player;
    if (Number.isFinite(duration) && duration > 0 && playbackRate > 0) {
      try { session.setPositionState?.({ duration, position: Math.max(0, Math.min(currentTime, duration)), playbackRate }); } catch { /* Optional OS control. */ }
    }
  };
  const events = ['play','playing','pause','ended','seeked','ratechange','durationchange'];
  for (const event of events) player.addEventListener(event,sync);
  sync();
  return () => {
    for (const event of events) player.removeEventListener(event,sync);
    if (session) { session.playbackState = 'none'; try { session.setPositionState?.(); } catch {} }
    if (claimed && audio?.type === 'playback' && previous) { try { audio.type = previous; } catch {} }
  };
}

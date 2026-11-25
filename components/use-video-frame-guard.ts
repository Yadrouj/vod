"use client";
import {useEffect,useRef,type RefObject} from 'react';
import {missingVideoFrames} from '@/lib/video-codec';

/** Detect silent video-decoder failures even when audio fires canplay/playing. */
export function useVideoFrameGuard(ref: RefObject<HTMLVideoElement | null>, key: string | undefined,
  onFailure: (video: HTMLVideoElement, detail: string) => void) {
  const callback = useRef(onFailure);
  useEffect(() => { callback.current = onFailure; }, [onFailure]);
  useEffect(() => {
    const video = ref.current;
    if (!key || !video) return;
    let frameCallbacks = 0, frameHandle: number | undefined, stopped = false, reported = false;
    const rendered = () => {
      if (typeof video.requestVideoFrameCallback === 'function') return frameCallbacks;
      try {
        const value = video.getVideoPlaybackQuality?.();
        if (value) return value.totalVideoFrames-value.droppedVideoFrames;
      } catch { /* A native player may not expose frame counters. */ }
      const legacy = (video as HTMLVideoElement & {webkitDecodedFrameCount?: number}).webkitDecodedFrameCount;
      return typeof legacy === 'number' ? legacy : null;
    };
    const frame = () => {
      if (stopped) return;
      frameCallbacks++;
      frameHandle = video.requestVideoFrameCallback(frame);
    };
    if (typeof video.requestVideoFrameCallback === 'function') frameHandle = video.requestVideoFrameCallback(frame);
    let since = performance.now(), position = video.currentTime, frames = rendered();
    const reset = () => { since = performance.now(); position = video.currentTime; frames = rendered(); };
    for (const event of ['seeking','seeked','pause','waiting','emptied','playing']) video.addEventListener(event,reset);
    document.addEventListener('visibilitychange',reset);
    const timer = window.setInterval(() => {
      if (reported || stopped || ref.current !== video) return;
      if (document.hidden || video.paused || video.seeking || video.ended || video.readyState < 2 || video.error) { reset(); return; }
      // Browsers may deliberately stop presenting offscreen video while audio
      // continues. Scrolling to the episode list is not a decoder failure.
      const box=video.getBoundingClientRect();
      if (!box.width||!box.height||box.bottom<=0||box.top>=innerHeight||box.right<=0||box.left>=innerWidth) { reset(); return; }
      const count = rendered();
      if (frames !== null && count !== null && count !== frames) { reset(); return; }
      if (video.currentTime < position) { reset(); return; }
      if (missingVideoFrames({wallMs:performance.now()-since, advancedSeconds:video.currentTime-position,
        width:video.videoWidth,height:video.videoHeight,framesAdvanced:count===null||frames===null?null:count-frames})) {
        reported = true;
        callback.current(video,'VIDEO_FRAMES_MISSING: playback time advanced without usable video frames; try an H.264/AVC version.');
      }
    },500);
    return () => {
      stopped = true; window.clearInterval(timer);
      for (const event of ['seeking','seeked','pause','waiting','emptied','playing']) video.removeEventListener(event,reset);
      document.removeEventListener('visibilitychange',reset);
      if (frameHandle !== undefined) video.cancelVideoFrameCallback?.(frameHandle);
    };
  },[ref,key]);
}

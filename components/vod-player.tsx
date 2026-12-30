"use client";

import { enterPlayerFullscreen } from "@/lib/player-fullscreen";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play } from "lucide-react";
import { PlayerEditionPicker } from "./player-edition-picker";
import { sourcePublisher, playbackEditionLabel } from "@/lib/player-editions";
import { MediaPlayerControls } from "./media-player-controls";
import { BrandLoader } from "@/components/brand-loader";
import { PlayerSubtitles } from "@/components/player-subtitles";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { DEFAULT_LOCALE, getDictionary, type Locale } from "@/lib/i18n";
import { playableLinks, playbackSourceLabel } from "@/lib/link-labels";
import type { VodLink } from "@/lib/types";
import { readProgress, saveHistoryValue, PROGRESS_KEY } from "@/lib/media-history";
import Link from "next/link";
import { downloadGateUrl } from "@/lib/download-gate";
import { PlaybackHelp } from "@/components/playback-help";
import { PlayerRecovery } from "@/components/player-recovery";
import { isRegionalPlaybackSource, isWizardingCenter, matchesPlaybackSource, needsPlaybackBuffer, nextPlaybackRecovery, preferredPlaybackIndex, regionalPlaybackHint, recoverySources, sourceHost, usesDolbyDigitalPlus, verifiedSubtitleReplacement } from "@/lib/playback-help";
import { failedPlaybackSources, notePlaybackResult, savedPlayback } from "@/lib/player-source-memory";
import styles from "./vod-player.module.css";
import { compatibleMediaIndex } from "@/lib/media-compatibility";
import { needsAacPlayback, observeAudioProgress } from "@/lib/audio-compatibility";
import { mediaDeliveryRoutes } from "@/lib/media-delivery";
import { useMediaWarmup } from './use-media-warmup';
import { useVideoFrameGuard } from './use-video-frame-guard';
import { playbackFailureText } from '@/lib/playback-help';
import { mirroredImageUrl } from "@/lib/image-url";
import { NextEpisode } from './next-episode';
import { nextEpisodeIndex as findNextEpisode } from '@/lib/next-episode';

const audioInterrupted = "Audio decoding stopped during playback.";
type FailureKind = "media" | "audio" | "video";

export function VodPlayer({
  title,
  itemId,
  posterUrl,
  links,
  isSeries = false,
  locale = DEFAULT_LOCALE,
  initialSource,
  resumeFromHistory = false,
  tvMode = false,
  autoPlay = false,
}: {
  title: string;
  itemId?: string;
  posterUrl: string | null | undefined;
  links: VodLink[];
  isSeries?: boolean;
  locale?: Locale;
  initialSource?: string;
  resumeFromHistory?: boolean;
  tvMode?: boolean;
  autoPlay?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerFrameRef = useRef<HTMLDivElement>(null);
  const bufferedRef = useRef(0);
  const playAfterSourceReadyRef = useRef(false);
  const pendingPlayRef = useRef(false);
  const pendingSeekRef = useRef<number | null>(null);
  const [choiceIndex, setChoiceIndex] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [sourceRevision, setSourceRevision] = useState(0);
  const [delivery, setDelivery] = useState({ url: "", index: 0 });
  const handledDeliveryFailure = useRef<HTMLMediaElement | null>(null);
  const handledSourceFailure = useRef<HTMLMediaElement | null>(null);
  const playingVideo = useRef<HTMLMediaElement | null>(null);
  const lastReconnect = useRef<number | null>(null);
  const lastAudioRetry = useRef<number | null>(null);
  const automaticSwitches = useRef(0);
  const bufferFailure = useRef<((video:HTMLMediaElement|null,code:number,detail:string,kind?:FailureKind)=>void)|null>(null);
  const [speed, setSpeed] = useState("1");
  const [volume, setVolume] = useState("0.85");
  const [paused, setPaused] = useState(true);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [subtitlesOpen, setSubtitlesOpen] = useState(false);
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [sourceReady, setSourceReady] = useState(false);
  const [message, setMessage] = useState("");
  const [subtitleSwitch, setSubtitleSwitch] = useState(false);
  const [mediaError, setMediaError] = useState(0);
  const [mediaErrorDetail, setMediaErrorDetail] = useState("");
  const [buffering, setBuffering] = useState(true);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [muted, setMuted] = useState(false);
  const lastSavedAt = useRef(0);
  const tvAutoplay = useRef(tvMode);
  const [failedSourceUrls, setFailedSourceUrls] = useState<Set<string>>(new Set());
  const playableSources = useMemo(
    () => playableLinks(links, { isSeries, title, includeAlternateFiles: true }),
    [isSeries, links, title],
  );
  const active = playableSources[activeIndex] ?? playableSources[0];
  const deliveryRoutes = useMemo(() => mediaDeliveryRoutes(active), [active]);
  const deliveryIndex = delivery.url === active?.url ? delivery.index : 0;
  const playbackUrl = deliveryRoutes[deliveryIndex] ?? active?.url;
  const [originalOnly, setOriginalOnly] = useState("");
  const audioKey = sourceReady && needsAacPlayback(playbackUrl) ? playbackUrl : undefined;
  const useCompatibleAudio = Boolean(audioKey && originalOnly !== audioKey);
  const mediaKey = `${sourceReady ? playbackUrl : "awaiting-source"}:${sourceRevision}:${useCompatibleAudio ? 'aac' : 'original'}`;
  useEffect(() => {
    const video = videoRef.current;
    if (!audioKey || !useCompatibleAudio || !video) return;
    let active = true;
    let stop: (() => void) | undefined;
    function failed() {
      if (active) bufferFailure.current?.(video, 3, audioInterrupted, "audio");
    }
    void import('@/lib/movie-audio-stream').then(({ playWithAac }) => {
      if (active) stop = playWithAac(video, audioKey, failed);
    }).catch(failed);
    return () => { active = false; stop?.(); };
  }, [audioKey, useCompatibleAudio, mediaKey]);
  useVideoFrameGuard(videoRef,sourceReady?mediaKey:undefined,(video,detail)=>sourceFailure(video,3,detail,"video"));
  useMediaWarmup(videoRef, sourceReady && !useCompatibleAudio ? mediaKey : undefined);
  const recoveries=useMemo(()=>active && mediaError ? recoverySources(active,playableSources,{differentServerFirst:mediaError!==3}):[],[active,playableSources,mediaError]);
  const nextRecovery=recoveries.find(({link})=>!failedSourceUrls.has(link.url));
  const t = getDictionary(locale);
  const controlsShowing = paused || settingsOpen || subtitlesOpen || selectionOpen || controlsVisible;
  const logicalUrl = active?.url;
  const deliveryCount = deliveryRoutes.length;
  const tryDeliveryFallback = useCallback((video: HTMLMediaElement | null, code: number) => {
    if (!video || video !== videoRef.current) return false;
    if (handledDeliveryFailure.current === video || handledSourceFailure.current === video) return true;
    if (code === 3 || !logicalUrl || deliveryIndex >= deliveryCount - 1) return false;
    handledDeliveryFailure.current = video;
    pendingSeekRef.current = pendingSeekRef.current ?? video.currentTime ?? 0;
    playAfterSourceReadyRef.current = playAfterSourceReadyRef.current || pendingPlayRef.current || !video.paused || playingVideo.current === video;
    setDelivery({ url: logicalUrl, index: deliveryIndex + 1 });
    setMediaError(0); setMediaErrorDetail(""); setMessage(""); setBuffering(true); setPaused(true);
    return true;
  }, [logicalUrl, deliveryIndex, deliveryCount]);

  // Keep timeout recovery current without resetting its deadline on every
  // playback progress render or retaining a stale selection-dialog state.
  useEffect(()=>{bufferFailure.current=sourceFailure;});
  useEffect(() => {
    if (!subtitleSwitch || buffering) return;
    const timeout = window.setTimeout(() => setSubtitleSwitch(false), 6000);
    return () => window.clearTimeout(timeout);
  }, [subtitleSwitch, buffering]);
  useEffect(() => {
    if (!buffering || !sourceReady || !active?.url || selectionOpen) return;
    const timer = setTimeout(() => {
      setBuffering(false);
      if (!needsPlaybackBuffer(videoRef.current, pendingPlayRef.current || playAfterSourceReadyRef.current)) return;
      if (useCompatibleAudio) { bufferFailure.current?.(videoRef.current, 3, audioInterrupted, "audio"); return; }
      if (tryDeliveryFallback(videoRef.current, 2)) return;
      bufferFailure.current?.(videoRef.current,2,"Source load timed out without usable playback data (20s)");
    }, useCompatibleAudio ? 120_000 : deliveryIndex < deliveryCount - 1 ? 8000 : 20000);
    return () => clearTimeout(timer);
  }, [buffering, sourceReady, active, locale, t.player.sourceError, sourceRevision, deliveryIndex, deliveryCount, tryDeliveryFallback, selectionOpen, useCompatibleAudio]);

  // A dropped connection can freeze the media clock without a waiting/error
  // event. Leave initial loading and seeks to the normal buffer timeout.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || paused || selectionOpen || !sourceReady) return;
    let position = video.currentTime;
    let since = performance.now();
    const audio = observeAudioProgress();
    const reset = () => { position = video.currentTime; since = performance.now(); audio.reset(); };
    const interruptions = ["seeking", "seeked", "waiting", "playing", "volumechange"];
    for (const event of interruptions) video.addEventListener(event, reset);
    const timer = window.setInterval(() => {
      if (document.hidden || video !== videoRef.current || playingVideo.current !== video ||
          video.paused || video.ended || video.seeking || video.error) {
        reset();
        return;
      }
      if (video.currentTime !== position) {
        position = video.currentTime;
        since = performance.now();
        if (audio.stalled(video, since)) bufferFailure.current?.(video, 3, audioInterrupted, "audio");
        return;
      }
      audio.reset();
      // A large HEVC fragment can take longer than the native reconnection
      // timeout. During AAC rebuffering the range watchdog handles failures.
      if (useCompatibleAudio && video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
        reset();
        return;
      }
      const threshold = useCompatibleAudio ? 32_000 : 10_000;
      if (performance.now() - since < threshold) return;
      if (!tryDeliveryFallback(video, 2)) bufferFailure.current?.(video, 2, "Playback stopped advancing for " + threshold / 1000 + "s");
    }, 1000);
    document.addEventListener("visibilitychange", reset);
    return () => {
      window.clearInterval(timer);
      for (const event of interruptions) video.removeEventListener(event, reset);
      document.removeEventListener("visibilitychange", reset);
    };
  }, [mediaKey, paused, selectionOpen, sourceReady, tryDeliveryFallback, useCompatibleAudio]);

  useEffect(() => {
    let current = true;
    queueMicrotask(() => {
      if (!current) return;
      setMediaError(0); setMediaErrorDetail(""); setMessage(""); setBuffered(0); setDuration(0); setTime(0);
      pendingSeekRef.current = null; playAfterSourceReadyRef.current = autoPlay; pendingPlayRef.current = false;
      const recentFailures = failedPlaybackSources(playableSources);
      setFailedSourceUrls(recentFailures);
      setSubtitleSwitch(false);
      automaticSwitches.current=0;
      lastReconnect.current = null;
      lastAudioRetry.current = null;
      if (!playableSources.length) {
        setSourceReady(false);
        setSelectionOpen(false);
        setBuffering(false);
        setMessage("");
        return;
      }
      try {
        const saved = readProgress();
        // Both links used to pass ?resume. The history rail requests a position,
        // while a publisher's Play button explicitly requests a particular file.
        const requested = !resumeFromHistory && playableSources.some(link => matchesPlaybackSource(link, initialSource))
          ? initialSource : undefined;
        const previous = savedPlayback(playableSources, saved, itemId, isSeries, initialSource);
        const remembered = previous && matchesPlaybackSource(previous.source, previous.url)
          ? previous.url : previous?.source.url ?? initialSource;
        const preferred = preferredPlaybackIndex(playableSources, requested, remembered, recentFailures);
        const match = compatibleMediaIndex(playableSources, preferred, videoRef.current, navigator.userAgent);
        if (match >= 0) {
          const previousSource = playableSources[preferred];
          const previousProgress = previousSource ? saved[previousSource.url] ?? saved[previousSource.sourceOriginalUrl ?? ''] : undefined;
          if (match !== preferred && previousProgress) {
            pendingSeekRef.current = typeof previousProgress === 'number' ? previousProgress : previousProgress.time;
          } else if (previous && playableSources[match].url !== previous.url && !requested) {
            pendingSeekRef.current = previous.time;
          }
          if (previous && verifiedSubtitleReplacement(previous.source, playableSources[match])) setSubtitleSwitch(true);
          setActiveIndex(match);
          setSelectionOpen(false);
          setSourceReady(true);
        } else {
          setActiveIndex(0);
          setSelectionOpen(false);
          setSourceReady(playableSources.length > 0);
        }
      } catch {
        setSourceReady(playableSources.length > 0);
      }
    });
    return () => { current = false; };
  }, [initialSource, playableSources, autoPlay, itemId, isSeries, resumeFromHistory]);

  useEffect(() => {
    const syncFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  function saveProgress(value: number) {
    if (!active?.url || !Number.isFinite(value) || value < 3) return;
    const entry = { title, itemId, posterUrl, url: active.url, time: Math.floor(value), duration: videoRef.current?.duration || undefined,
      season: isSeries ? active.season : null, episode: isSeries ? active.episode : null, quality: active.quality, at: Date.now() };
    const previous = Object.entries(readProgress()).filter(([url]) => url !== active.url)
      .sort((a, b) => (typeof b[1] === "number" ? 0 : b[1].at) - (typeof a[1] === "number" ? 0 : a[1].at)).slice(0, 49);
    saveHistoryValue(PROGRESS_KEY, { [active.url]: entry, ...Object.fromEntries(previous) }, "sarvnema-progress");
  }

  const sources = useMemo(
    () =>
      playableSources.map((link, index) => ({
        ...link,
        label: playbackSourceLabel(link, index, isSeries, t.player.source),
      })),
    [isSeries, playableSources, t.player.source]
  );
  const hasStructuredEpisodes = useMemo(() => isSeries && sources.some((source) => source.season != null && source.episode != null), [isSeries, sources]);
  const selectedIndex = selectionOpen ? choiceIndex : activeIndex;
  const selectedSeason = hasStructuredEpisodes ? sources[selectedIndex]?.season ?? sources.find((source) => source.season != null)?.season ?? 0 : 0;
  const selectedEpisode = hasStructuredEpisodes ? sources[selectedIndex]?.episode ?? sources.find((source) => source.season === selectedSeason)?.episode ?? 0 : 0;
  const seasons = hasStructuredEpisodes && selectionOpen
    ? [...new Set(sources.map((source) => source.season).filter((season): season is number => season != null))].sort((a, b) => a - b)
    : [];

  const nextEpisodeIndex = useMemo(() => isSeries ? findNextEpisode(playableSources,active) : -1,[isSeries,playableSources,active]);
  function playNextEpisode() {
    if (nextEpisodeIndex < 0) return;
    changeSource(String(nextEpisodeIndex));
    // Ended media is paused: explicitly continue and never restore old progress
    // from another visit to the next episode.
    pendingSeekRef.current = 0;
    playAfterSourceReadyRef.current = true;
  }

  function openEpisodes() { setChoiceIndex(activeIndex); setSelectionOpen(true); setSettingsOpen(false); }
  const episodes = hasStructuredEpisodes && selectionOpen
    ? [...new Set(sources.filter((source) => source.season === selectedSeason).map((source) => source.episode).filter((episode): episode is number => episode != null))].sort((a, b) => a - b)
    : [];
  const episodeVariants = useMemo(()=>selectionOpen ? sources
      .map((source, index) => ({ source, index }))
      .filter(({ source }) => !hasStructuredEpisodes || source.season === selectedSeason && source.episode === selectedEpisode)
    : [],[selectionOpen,sources,hasStructuredEpisodes,selectedSeason,selectedEpisode]);

  function togglePlay() {
    const video = videoRef.current;
    if (!video || !sourceReady || !active?.url) return;
    setControlsVisible(true);
    if (video.paused) {
      setBuffering(true);
      if (mediaError || video.error) { retrySource(); return; }
      attemptPlay(video);
    } else {
      pendingPlayRef.current = false; playAfterSourceReadyRef.current = false;
      video.pause();
    }
  }

  function attemptPlay(video: HTMLVideoElement) {
    pendingPlayRef.current = true;
    if (useCompatibleAudio && !video.src) {
      playAfterSourceReadyRef.current = true;
      return;
    }
    setBuffering(needsPlaybackBuffer(video, true));
    void video.play().then(() => {
      if (videoRef.current !== video) return;
      pendingPlayRef.current = false;
      setBuffering(needsPlaybackBuffer(video));
    }).catch((error: unknown) => {
      // A promise from a detached, failed source must not poison its replacement.
      if (videoRef.current !== video || (error as { name?: string })?.name === "AbortError") return;
      setBuffering(false);
      if (video.error || (error as { name?: string })?.name !== "NotAllowedError") {
        if (tryDeliveryFallback(video, video.error?.code ?? 2)) return;
        sourceFailure(video,video.error?.code??2,video.error?.message || (error instanceof Error ? `${error.name}: ${error.message}` : "Playback failed"));
      } else {
        pendingPlayRef.current = false;
        setPaused(true);
        setMessage(locale === "fa" ? "برای شروع پخش، دکمهٔ پخش را بزن." : "Tap Play to start this source.");
      }
    });
  }

  function retrySource() {
    automaticSwitches.current=0;
    lastReconnect.current = null;
    lastAudioRetry.current = null;
    if (active?.url) setDelivery({ url: active.url, index: 0 });
    if (active?.url) setFailedSourceUrls(previous => { const next = new Set(previous); next.delete(active.url); return next; });
    reloadAt(pendingSeekRef.current ?? (videoRef.current?.currentTime || time || null));
  }

  function reloadAt(position: number | null, play = true) {
    pendingSeekRef.current = position;
    playAfterSourceReadyRef.current = play;
    pendingPlayRef.current = false;
    setMediaError(0); setMediaErrorDetail(""); setMessage(""); setBuffering(true); setPaused(true);
    setSourceReady(true); setSourceRevision(value => value + 1);
  }

  function seek(value: string) {
    const video = videoRef.current;
    if (!video) return;
    if (!Number.isFinite(video.duration)) return;
    const next = Math.max(0, Math.min(video.duration, Number(value)));
    video.currentTime = next;
    setTime(next);
  }

  function updateSpeed(value: string) {
    setSpeed(value);
    if (videoRef.current) videoRef.current.playbackRate = Number(value);
  }

  function sourceFailure(video:HTMLMediaElement|null,code:number,detail:string,kind:FailureKind="media") {
    if(!active||!video||video!==videoRef.current||handledSourceFailure.current===video)return;
    handledSourceFailure.current=video;
    const interrupted = playingVideo.current === video;
    const wantedPlayback=interrupted||pendingPlayRef.current||playAfterSourceReadyRef.current||!video.paused;
    if (kind === "audio" || (kind === "media" && useCompatibleAudio)) {
      const previousRetry = lastAudioRetry.current;
      const resumeAt = pendingSeekRef.current ?? (video.currentTime || time || previousRetry || 0);
      // A browser without MSE or a host without range support still gets its
      // native startup fallback. Never silently downgrade a working AAC stream.
      if (useCompatibleAudio && audioKey && !interrupted && !video.played.length && previousRetry === null) {
        pendingSeekRef.current ??= video.currentTime || null;
        playAfterSourceReadyRef.current = wantedPlayback;
        setOriginalOnly(audioKey);
        setBuffering(true);
        return;
      }
      if (previousRetry === null || (interrupted && Math.abs(resumeAt - previousRetry) >= 30)) {
        lastAudioRetry.current = resumeAt;
        reloadAt(resumeAt, wantedPlayback);
        return;
      }
      pendingSeekRef.current = resumeAt;
      video.pause();
      pendingPlayRef.current = false;
      playAfterSourceReadyRef.current = false;
      setPaused(true);
      setBuffering(false);
      setMediaError(3);
      setMediaErrorDetail(audioInterrupted);
      setMessage("");
      return;
    }
    // Reopen a previously working stream at its last position, including
    // single-source films. A brief "playing" event must not create a retry loop.
    const position = video.currentTime || time;
    if (code === 2 && interrupted && !selectionOpen && !video.ended &&
        (lastReconnect.current === null || Math.abs(position - lastReconnect.current) >= 30)) {
      lastReconnect.current = position;
      reloadAt(position);
      return;
    }
    const failed=new Set(failedSourceUrls).add(active.url);
    if ((code === 2 || code === 4) && navigator.onLine !== false) notePlaybackResult(active, true);
    setFailedSourceUrls(failed);
    const next=nextPlaybackRecovery(active,playableSources,failed,code,video);
    if(!selectionOpen&&automaticSwitches.current<2&&next&&(wantedPlayback||!video.duration)){
      automaticSwitches.current++;
      // An error can reset currentTime before the event, or arrive before
      // metadata has restored the position on an explicitly selected file.
      const saved = readProgress();
      const progress = saved[active.url] ?? saved[active.sourceOriginalUrl ?? ""];
      pendingSeekRef.current ??= position || (typeof progress === "number" ? progress : progress?.time) || 0;
      changeSource(String(next.index),true);
      setMessage(locale === "fa" ? "در حال اتصال به منبع جایگزین…" : "Trying another source…");
      return;
    }
    video.pause();
    pendingPlayRef.current=false;playAfterSourceReadyRef.current=false;
    setBuffering(false);setPaused(true);setMediaError(code);setMediaErrorDetail(detail);
    setMessage(code===3?playbackFailureText(code,locale==='fa',active):isRegionalPlaybackSource(active)?regionalPlaybackHint(locale==='fa',active):t.player.sourceError);
  }

  function changeSource(value: string, automatic=false) {
    if(!automatic)automaticSwitches.current=0;
    const requestedIndex = Number(value);
    const nextIndex = automatic ? requestedIndex : compatibleMediaIndex(playableSources,requestedIndex,videoRef.current,navigator.userAgent);
    if (nextIndex === activeIndex) {
      if (mediaError) retrySource();
      else if (requestedIndex !== nextIndex && videoRef.current) attemptPlay(videoRef.current);
      return;
    }
    const next = playableSources[nextIndex];
    if (!next) return;
    setSubtitleSwitch(Boolean(automatic && active && verifiedSubtitleReplacement(active, next)));
    lastReconnect.current = null;
    lastAudioRetry.current = null;
    setDelivery({ url: next.url, index: 0 });
    const sameEpisode = !isSeries || (next.season === active?.season && next.episode === active?.episode);
    pendingSeekRef.current = sameEpisode ? pendingSeekRef.current ?? videoRef.current?.currentTime ?? 0 : null;
    // onEnded already removed the completed episode from resume history.
    if (!videoRef.current?.ended) saveProgress(videoRef.current?.currentTime ?? 0);
    setMediaError(0);
    setMediaErrorDetail("");
    setMessage("");
    const wasPlaying = Boolean(mediaError || pendingPlayRef.current || playAfterSourceReadyRef.current ||
      (videoRef.current && (!videoRef.current.paused || playingVideo.current === videoRef.current)));
    pendingPlayRef.current = false;
    videoRef.current?.pause();
    setActiveIndex(nextIndex);
    setPaused(true);
    setBuffering(true);
    setTime(0);
    setDuration(0);
    setBuffered(0);
    bufferedRef.current = 0;
    setSourceRevision(value => value + 1);
    setSettingsOpen(false);
    setSourceReady(true);
    playAfterSourceReadyRef.current = wasPlaying;
  }

  async function toggleFullscreen() {
    const el = playerFrameRef.current;
    if (!el) return;
    try { if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await enterPlayerFullscreen(el);
    }
    } catch { setMessage(locale === "fa" ? "تمام‌صفحه در این مرورگر در دسترس نیست." : "Fullscreen is unavailable in this browser."); }
  }

  function confirmSource() {
    setSelectionOpen(false);
    if (choiceIndex === activeIndex) {
      if (mediaError || videoRef.current?.error) retrySource();
      else if (videoRef.current) attemptPlay(videoRef.current);
    } else {
      changeSource(String(choiceIndex));
      playAfterSourceReadyRef.current = true;
    }
  }

  function chooseSeriesSource(next: { season?: number; episode?: number }) {
    const season = next.season ?? selectedSeason;
    const episode = next.episode ?? selectedEpisode;
    const index = sources.findIndex((source) => (
      source.season === season
      && source.episode === episode
    ));
    if (index >= 0) setChoiceIndex(index);
  }

  return (
    <div className="player-shell">
      <div
        ref={playerFrameRef}
        data-watch-player={!tvMode || undefined}
        className={`${styles.player} pro-player ${paused ? "is-paused" : "is-playing"} ${controlsShowing ? "is-controls-visible" : "is-controls-hidden"}`}
        dir="ltr"
        tabIndex={0}
        data-tv-initial={tvMode || undefined}
        data-tv-focus={tvMode ? "player" : undefined}
        data-tv-player={tvMode || undefined}
        aria-label={locale === "fa" ? "پلیر ویدئو؛ فاصله برای پخش، جهت‌ها برای جابه‌جایی" : "Video player: Space to play, arrows to seek"}
      >
        <video
          data-analytics-media="video"
          data-analytics-id={itemId}
          data-series-season={isSeries?active?.season:undefined}
          data-series-episode={isSeries?active?.episode:undefined}
          data-analytics-provider={active ? sourceHost(active) : undefined}
          ref={videoRef}
          key={mediaKey}
          className="player"
          data-audio-mode={audioKey ? useCompatibleAudio ? 'aac' : 'original' : undefined}
          src={sourceReady && !useCompatibleAudio ? playbackUrl : undefined}
          poster={mirroredImageUrl(posterUrl ?? undefined)}
          playsInline
          preload={sourceReady ? tvMode ? "auto" : "metadata" : "none"}
          onLoadStart={() => setBuffering(true)}
          onLoadedMetadata={(event) => {
            setMediaError(0);
            setMessage("");
            event.currentTarget.volume = Number(volume);
            event.currentTarget.playbackRate = Number(speed);
            const duration = Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0;
            setDuration(duration);
            const progress = readProgress();
            const saved = progress[active?.url ?? ""] ?? progress[active?.sourceOriginalUrl ?? ""];
            const switchingQuality = pendingSeekRef.current !== null;
            const resumeAt = pendingSeekRef.current ?? (typeof saved === "number" ? saved : saved?.time);
            pendingSeekRef.current = null;
            event.currentTarget.muted = muted;
            if (resumeAt && duration > 0 && (switchingQuality || resumeAt < duration - 8)) {
              const restoredTime = Math.min(resumeAt, Math.max(0, duration - .1));
              event.currentTarget.currentTime = restoredTime;
              setTime(restoredTime);
              if (!switchingQuality) setMessage(locale === "fa" ? `ادامه پخش از ${formatTime(restoredTime)}` : `Resuming from ${formatTime(restoredTime)}`);
            }
            setBuffering(needsPlaybackBuffer(event.currentTarget, pendingPlayRef.current || playAfterSourceReadyRef.current));
            bufferedRef.current = 0;
            setBuffered(0);
            // With metadata-only preload, a replacement may never reach
            // canplay until play() requests data at the restored position.
            if (playAfterSourceReadyRef.current || tvAutoplay.current) {
              tvAutoplay.current = false;
              playAfterSourceReadyRef.current = false;
              attemptPlay(event.currentTarget);
            }
          }}
          onCanPlay={() => setBuffering(false)}
          onWaiting={() => setBuffering(true)}
          onStalled={event => { if (needsPlaybackBuffer(event.currentTarget, pendingPlayRef.current || playAfterSourceReadyRef.current)) setBuffering(true); }}
          onTimeUpdate={(event) => {
            const current = event.currentTarget.currentTime;
            setTime(current);
            if (Date.now() - lastSavedAt.current > 5000) { lastSavedAt.current = Date.now(); saveProgress(current); }
          }}
          onProgress={(event) => {
            const video = event.currentTarget;
            if (video.duration && video.buffered.length) {
              const next = (video.buffered.end(video.buffered.length - 1) / video.duration) * 100;
              if (Math.abs(bufferedRef.current - next) >= 0.5) {
                bufferedRef.current = next;
                setBuffered(next);
              }
            }
          }}
          onEnded={() => { pendingPlayRef.current = false; playAfterSourceReadyRef.current = false; setPaused(true); if (active?.url) { const progress = readProgress(); delete progress[active.url]; saveHistoryValue(PROGRESS_KEY, progress, "sarvnema-progress"); } }}
          onPlaying={(event) => { playingVideo.current = event.currentTarget; automaticSwitches.current=0; pendingPlayRef.current = false; if (active?.url) { notePlaybackResult(active, false); setFailedSourceUrls(previous => { const next = new Set(previous); next.delete(active.url); return next; }); } setBuffering(false); setMediaError(0); setMessage(""); }}
          onPlay={() => { setPaused(false); setControlsVisible(true); }}
          onPause={(event) => {
            // Some browsers pause automatically before reporting a network error.
            if (!event.currentTarget.error) playingVideo.current = null;
            setPaused(true);
            setControlsVisible(true);
          }}
          onVolumeChange={(event) => { setMuted(event.currentTarget.muted); setVolume(String(event.currentTarget.volume)); }}
          onError={(event) => {
            if (event.currentTarget !== videoRef.current) return;
            if (tryDeliveryFallback(event.currentTarget, event.currentTarget.error?.code ?? 2)) return;
            sourceFailure(event.currentTarget,event.currentTarget.error?.code??2,event.currentTarget.error?.message||"The browser did not provide a media error description");
          }}
        />

        {mediaError > 0 && active && !settingsOpen && !selectionOpen && !subtitlesOpen && <PlayerRecovery
          fa={locale === "fa"} source={active} onRetry={retrySource}
          audioInterrupted={mediaErrorDetail === audioInterrupted}
          code={mediaError} detail={mediaErrorDetail} sourceLabel={playbackEditionLabel(active,locale==='fa')}
          onNext={nextRecovery ? () => { changeSource(String(nextRecovery.index)); playAfterSourceReadyRef.current = true; } : undefined}
          nextLabel={nextRecovery ? sourcePublisher(nextRecovery.link,locale==="fa") : undefined}
          onChoose={() => { openEpisodes(); setControlsVisible(true); }} />}

        {buffering && sourceReady && active?.url && !selectionOpen && (
          <div className="player-loading">
            <BrandLoader label={t.common.loading} compact />
          </div>
        )}

        {!active?.url && (
          <div className="player-no-full-source" role="status" dir={locale === "fa" ? "rtl" : "ltr"}>
            <strong>{t.player.fullSourceUnavailable}</strong>
            {itemId && <Link href={`/${itemId}#downloads`}>{locale === "fa" ? "بررسی همه لینک‌ها و منابع دانلود" : "Check all download links & sources"}</Link>}
          </div>
        )}

        <div className="player-top-glass">
          <strong>{title}</strong>
          <span>{active?playbackEditionLabel(active,locale==='fa'):t.player.source}</span>
        </div>

        <div className="player-osd">
          {message ? <span>{message}</span> : subtitleSwitch && !mediaError && <span role="status" data-subtitle-switch dir="auto">
            {locale === "fa" ? "منبع جایگزین زیرنویس فارسی چسبیده دارد و نمی‌توان آن را خاموش کرد." : "The alternate source has Persian subtitles that cannot be turned off."}
          </span>}
        </div>

        <MediaPlayerControls
          tvMode={tvMode}
          pageShortcuts={!tvMode}
          mediaKey={mediaKey}
          frameRef={playerFrameRef} mediaRef={videoRef} paused={paused} time={time} duration={duration} buffered={buffered}
          rate={Number(speed)} onRate={value => updateSpeed(String(value))} onPlay={togglePlay} onSeek={value => seek(String(value))}
          onFullscreen={() => void toggleFullscreen()} fullscreen={fullscreen} locale={locale} canPlay={Boolean(active?.url && sourceReady)}
          sources={active ? [{value:String(activeIndex),label:playbackEditionLabel(active,locale==='fa')}] : []}
          onChooseSource={openEpisodes}
          source={String(activeIndex)} onSource={changeSource} settingsOpen={settingsOpen} onSettings={open => { setSettingsOpen(open); if (open) setSubtitlesOpen(false); }}
          onSubtitles={itemId ? () => { setSubtitlesOpen(value => !value); setSettingsOpen(false); } : undefined}
          onEpisodes={hasStructuredEpisodes ? openEpisodes : undefined} onNext={nextEpisodeIndex >= 0 ? playNextEpisode : undefined}
          onVisibility={setControlsVisible} panelOpen={subtitlesOpen || selectionOpen}
        />
        {sourceReady && <NextEpisode key={`next:${mediaKey}`} itemId={itemId} mediaRef={videoRef} next={playableSources[nextEpisodeIndex]} onSeek={seek}
          time={time} duration={duration} paused={paused} suspended={Boolean(mediaError || settingsOpen || subtitlesOpen || selectionOpen)}
          onNext={playNextEpisode} fa={locale==='fa'}/>}
        {itemId && (
          <PlayerSubtitles
            key={`${itemId}:${active?.season || ''}:${active?.episode || ''}`}
            locale={locale}
            videoRef={videoRef}
            itemId={itemId}
            title={title}
            sourceKey={mediaKey}
            sourceLabel={sources[activeIndex]?.label ?? ""}
            sourceSubtitleUrl={active?.subtitleUrl ?? null}
            sourceSubtitles={active?.subtitles}
            sourceGroup={active?.group}
            season={active?.season} episode={active?.episode}
            open={subtitlesOpen}
            onClose={() => setSubtitlesOpen(false)}
          />
        )}
        {selectionOpen && sources.length > 0 && (
          <ResponsiveDialog open={selectionOpen} onClose={() => setSelectionOpen(false)} title={locale === "fa" ? "انتخاب نسخهٔ پخش" : "Choose playback"} dir={locale === "fa" ? "rtl" : "ltr"}
            footer={<button type="button" onClick={confirmSource}><Play size={18} fill="currentColor" />{locale === "fa" ? "شروع پخش" : "Start playback"}</button>}>
            <div className={styles.editionCard} dir={locale === "fa" ? "rtl" : "ltr"}>
              <h3>{title}</h3>
              <p>
                {isSeries
                  ? locale === "fa"
                    ? "قسمت و کیفیت پخش را انتخاب کن."
                    : "Select an episode and playback quality."
                  : locale === "fa"
                    ? "کیفیت پخش را انتخاب کن."
                    : "Select a playback quality."}
              </p>
              {hasStructuredEpisodes ? (
                <div className="player-series-choice-grid">
                  <label>
                    <span>{locale === "fa" ? "فصل" : "Season"}</span>
                    <select className="select" aria-label={locale === "fa" ? "فصل" : "Season"} value={selectedSeason} onChange={(event) => {
                      const season = Number(event.target.value);
                      const firstEpisode = sources.find((source) => source.season === season)?.episode;
                      chooseSeriesSource({ season, episode: firstEpisode ?? 0 });
                    }}>
                      {seasons.map((season) => <option key={season} value={season}>{locale === "fa" ? `فصل ${season}` : `Season ${season}`}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>{locale === "fa" ? "قسمت" : "Episode"}</span>
                    <select className="select" aria-label={locale === "fa" ? "قسمت" : "Episode"} value={selectedEpisode} onChange={(event) => chooseSeriesSource({ episode: Number(event.target.value) })}>
                      {episodes.map((episode) => <option key={episode} value={episode}>{locale === "fa" ? `قسمت ${episode}` : `Episode ${episode}`}</option>)}
                    </select>
                  </label>
                </div>
              ) : null}
              <PlayerEditionPicker variants={episodeVariants} choice={choiceIndex} onChoose={setChoiceIndex} fa={locale==="fa"} failedUrls={failedSourceUrls}/>
            </div>
          </ResponsiveDialog>
        )}
      </div>
      {mediaError !== 3 && isRegionalPlaybackSource(active) && (
        <aside className={styles.sourceHelp} dir={locale === "fa" ? "rtl" : "ltr"}>
          <details>
            <summary>{isWizardingCenter(active)
              ? locale === "fa" ? "پخش فقط با IP ایران" : "Iranian IP required"
              : locale === "fa" ? "راهنمای پخش و VPN" : "Playback & VPN help"}</summary>
            <p>{regionalPlaybackHint(locale === "fa", active)}</p>
          </details>
          <button type="button" onClick={openEpisodes}>{locale === "fa" ? "انتخاب نسخه" : "Choose version"}</button>
        </aside>
      )}
      {(!mediaError || mediaErrorDetail === audioInterrupted) && active && usesDolbyDigitalPlus(active) && (
        <aside className={styles.sourceHelp} dir={locale === "fa" ? "rtl" : "ltr"} data-audio-help>
          <details>
            <summary>{useCompatibleAudio
              ? locale === "fa" ? "پخش با صدای سازگار · AAC" : "Compatible audio · AAC"
              : locale === "fa" ? "تصویر دارید ولی صدا ندارید؟" : "Picture but no sound?"}</summary>
            <p>{locale === "fa"
              ? "صدای این فایل دالبی دیجیتال پلاس است. اگر مرورگرتان از آن پشتیبانی نمی‌کند، فایل را در پخش‌کننده‌ای سازگار مثل VLC باز کنید."
              : "This file uses Dolby Digital Plus. If your browser plays it without sound, open the file in a compatible player such as VLC."}</p>
            <a href={downloadGateUrl({ url: active.url, title, itemId, quality: active.quality ?? undefined })} target="_blank" rel="noreferrer">
              {locale === "fa" ? "دریافت همین نسخه" : "Get this version"}
            </a>
          </details>
          {audioKey ? <button type="button" onClick={() => {
            const video = videoRef.current;
            lastAudioRetry.current = null;
            pendingSeekRef.current ??= video?.currentTime || time || null;
            playAfterSourceReadyRef.current = Boolean(mediaError || (video && !video.paused));
            setMediaError(0);
            setMediaErrorDetail("");
            setOriginalOnly(useCompatibleAudio ? audioKey : "");
            setBuffering(true);
          }}>{useCompatibleAudio
            ? locale === "fa" ? "صدای اصلی" : "Original audio"
            : locale === "fa" ? "فعال‌سازی صدای سازگار" : "Use compatible audio"}</button>
            : <button type="button" onClick={openEpisodes}>{locale === "fa" ? "انتخاب نسخه" : "Choose version"}</button>}
        </aside>
      )}
      {mediaError > 0 && mediaErrorDetail !== audioInterrupted && active && <PlaybackHelp key={active.url} link={active} code={mediaError} fa={locale === "fa"} itemId={itemId}
        onRetry={retrySource}
        onChoose={() => { openEpisodes(); setControlsVisible(true); playerFrameRef.current?.scrollIntoView({ block: "center", behavior: "auto" }); }} />}
    </div>
  );
}

function formatTime(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0:00";
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor(value / 60) % 60;
  const seconds = Math.floor(value % 60).toString().padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

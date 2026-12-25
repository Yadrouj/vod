"use client";

import { Captions, Download, Heart, Keyboard, ListMusic, Pause, Play, Repeat2, RotateCw, Settings, Shuffle, SkipBack, SkipForward, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from "react";
import type { MusicSource, MusicTrack } from "@/lib/music-types";
import { ResponsiveDialog, useMobilePlayer } from "@/components/responsive-dialog";
import { MusicLyrics } from "@/components/music-lyrics";
import Link from "next/link";
import { WatchTogetherLauncher } from "./watch-together-launcher";
import { musicPartyMedia } from "@/lib/watch-party-music";
import { downloadGateUrl } from "@/lib/download-gate";
import { compatibleMediaIndex, nextUntriedMusicSource } from "@/lib/media-compatibility";
import { hasMusicPlayback } from "@/lib/music-availability";
import { useMediaWarmup } from './use-media-warmup';
import { attachMusicLockScreen } from '@/lib/music-lock-screen';
import { mirroredImageUrl } from "@/lib/image-url";
import albumStyles from './album-library.module.css';
import {ContentShare} from './content-share';
import { uploadedMusicPath } from '@/lib/uploaded-music';
import {attachMusicSession} from '@/lib/music-session-client';
import {markMusicIntent} from '@/lib/music-session';
import {recordMusicHistory} from '@/lib/music-history';
import {crossfade, flatDeck, loopTarget, mixTracks, mixWindow, neutralMixer, validBpm, type BeatGrid, type LiveMixer, type LoopRegion, type Mix} from '@/lib/music-automix';
import { analyzeBeatSample, DjAudio } from '@/lib/music-dj-audio';
import {AutoMix} from './music-automix';
import {YaldaOrnament} from './yalda-ornament';
import { adjacentMusicRate, MUSIC_RATES, musicKeyboardTarget, musicShortcut, musicShortcutPosition } from "@/lib/music-shortcuts";
import keyStyles from "./music-shortcuts.module.css";

const PLAYBACK_KEY = "sarvnema-music-playback";
const LIKES_KEY = "sarvnema-music-likes";
const EMPTY_QUEUE:MusicTrack[]=[];
const shortcutHelp = [
  ["Space / K", "پخش یا مکث"],
  ["← / →", "۵ ثانیه عقب یا جلو"],
  ["J / L", "۱۰ ثانیه عقب یا جلو"],
  ["0 – 9", "رفتن به ۰ تا ۹۰ درصد آهنگ"],
  ["↑ / ↓", "کم و زیاد کردن صدا"],
  ["M", "قطع یا وصل صدا"],
  ["Shift + N", "آهنگ بعدی"],
  ["Shift + P", "آهنگ قبلی"],
  ["< / >", "کاهش یا افزایش سرعت"],
  ["?", "نمایش این راهنما"],
];

type RepeatMode = "off" | "all" | "one";
export type MusicPlaybackSettings = { trackId: string; sourceUrl?: string; position?:number; resumePlaying?:boolean; volume: number; muted: boolean; rate: number; shuffle: boolean; repeat: RepeatMode; mix?: Mix };

export function MusicPlayerEngine({
  track,
  queue = EMPTY_QUEUE,
  onTrackPlay,
  playRequest = 0,
  lyricsAutoOpen = false,
  immersive = false,
  inline = false,
  preview = false,
  albumMode = false,
  settings,
  playbackOrigin,
  compact = false,
  onActivate,
  onReady,
}: {
  track: MusicTrack;
  queue?: MusicTrack[];
  onTrackPlay?: (track: MusicTrack) => void;
  /** Increment this from a parent click to begin playback without a DOM ref. */
  playRequest?: number;
  lyricsAutoOpen?: boolean;
  immersive?: boolean;
  inline?: boolean;
  /** Render the complete controls without owning media or interrupting playback. */
  preview?: boolean;
  albumMode?: boolean;
  settings?: MusicPlaybackSettings;
  playbackOrigin?:string;
  compact?:boolean;
  onActivate?: (track: MusicTrack, settings: MusicPlaybackSettings) => void;
  onReady?: () => void;
}) {
  const media = useRef<HTMLAudioElement | HTMLVideoElement>(null);
  const autoplayTrackId = useRef<string | null>(null);
  const handledPlayRequest = useRef(0);
  const restored=settings?.position!=null;
  const allTracks = useMemo(() => uniqueTracks(restored?[...queue,track]:[track, ...queue])
    .filter(t => t.id === track.id || hasMusicPlayback(t)), [queue, track,restored]);
  const mixable = useMemo(() => allTracks.filter(t => t.kind === 'track' && mixSource(t)), [allTracks]);
  const [mix,setMix] = useState<Mix|null>(settings?.mix ?? null);
  const [live,setLive] = useState<LiveMixer>(neutralMixer);
  const [loop,setLoop] = useState<LoopRegion|null>(null);
  const [fxEnabled,setFxEnabled] = useState(false);
  const library = useMemo(()=>mix ? mixTracks(mixable,mix) : allTracks,[mix,mixable,allTracks]);
  const [activeIndex, setActiveIndex] = useState(()=>Math.max(0,library.findIndex(t=>t.id===track.id)));
  const activeTrack = library[activeIndex] ?? track;
  const streams = useMemo(() => uniqueSources(activeTrack.sources), [activeTrack.sources]);
  const selectedSourceIndex = settings?.trackId === activeTrack.id ? streams.findIndex(item => item.url === settings.sourceUrl) : -1;
  const defaultSourceIndex = selectedSourceIndex >= 0 ? selectedSourceIndex : preferredSourceIndex(streams, activeTrack.kind);
  const [sourceIndex, setSourceIndex] = useState(defaultSourceIndex);
  const source = streams[sourceIndex] ?? streams[defaultSourceIndex] ?? null;
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(settings?.volume ?? 0.9);
  const [muted, setMuted] = useState(settings?.muted ?? false);
  const [rate, setRate] = useState(settings?.rate ?? 1);
  const [toneShift, setToneShift] = useState(false);
  function changeSpeed(next: number) { setToneShift(false); setRate(next); }
  const [shuffle, setShuffle] = useState(settings?.shuffle ?? false);
  const [repeat, setRepeat] = useState<RepeatMode>(settings?.repeat ?? "off");
  const mobile = useMobilePlayer();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState("");
  const feedbackTimer = useRef<number | undefined>(undefined);
  const liked = useSyncExternalStore(subscribeLikes, () => readLiked(activeTrack.id), () => false);
  const [sourceIssue, setSourceIssue] = useState("");
  const [useDirectSource, setUseDirectSource] = useState(false);
  const [sourceRevision, setSourceRevision] = useState(0);
  const [terminalError, setTerminalError] = useState(false);
  const failedSources = useRef(new Set<string>());
  const compatibilityChecked = useRef("");
  const pendingSeek = useRef<number | null>(null);
  const [lyricsOpen, setLyricsOpen] = useState(lyricsAutoOpen);
  const hasVideo = activeTrack.kind === "video" || /\.(?:mp4|mkv|webm)(?:$|\?)/i.test(source?.url ?? "");
  const playbackUrl = source ? (useDirectSource ? source.url : musicPlaybackUrl(activeTrack.id, source.url)) : "";
  const mediaKey = `${playbackUrl}:${sourceRevision}`;
  const standby = useRef<HTMLAudioElement>(null);
  const cancelFade = useRef<(()=>void)|null>(null);
  const completeFade = useRef<((ended?:boolean)=>boolean)|null>(null);
  const completedDeck = useRef<HTMLMediaElement|null>(null);
  const promotedDeck = useRef<HTMLAudioElement|null>(null);
  const dsp = useRef<DjAudio|null>(null);
  const controls = useRef({volume,muted,rate,toneShift,live});
  useLayoutEffect(()=>{ controls.current = {volume,muted,rate,toneShift,live}; });
  const nextTrack = library[activeIndex+1] ?? (repeat==='all'?library[0]:undefined);
  const loopHere = loop?.id === activeTrack.id ? loop : null;
  const [beatEstimates,setBeatEstimates] = useState<Record<string,BeatGrid|null>>({});
  const beatGridRef = useRef<{outgoing?:BeatGrid;incoming?:BeatGrid}>({});
  const gridFor = (id:string) => mix?.beats?.[id] && validBpm(mix.beats[id].bpm) ? mix.beats[id] : beatEstimates[id] ?? undefined;
  const mixGrid = mix?.beatmatch ? {outgoing:gridFor(activeTrack.id),incoming:nextTrack && gridFor(nextTrack.id)} : {};
  useLayoutEffect(()=>{beatGridRef.current=mixGrid;});
  useEffect(()=>{
    if (!mix?.beatmatch || preview || !nextTrack || !playing) return;
    const abort = new AbortController();
    for(const item of [activeTrack,nextTrack]){
      if (item.id in beatEstimates || (mix.beats?.[item.id] && validBpm(mix.beats[item.id].bpm))) continue;
      const url=mixSource(item);
      if(!url) continue;
      const timeout=setTimeout(()=>abort.abort(),12000);
      void analyzeBeatSample(url,abort.signal)
        .catch(()=>null).then(result=>{
          if(!abort.signal.aborted) setBeatEstimates(state=>({...state,[item.id]:result}));
        }).finally(()=>clearTimeout(timeout));
    }
    return()=>abort.abort();
  // Keep in-flight estimates for this pair; adding one result shouldn't cancel the other.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[mix,preview,activeTrack,nextTrack,playing]);
  const windowPlan = mix && mixWindow(duration,Infinity,mix.seconds,mix,mixGrid);
  const isNearMix = !!windowPlan && currentTime >= windowPlan.start - 12;
  const mixNext = mix && !preview && !hasVideo && !loopHere && isNearMix ? nextTrack : undefined;
  const mixUrl = mixNext && mixNext.id !== activeTrack.id ? mixSource(mixNext) : null;
  useLayoutEffect(()=>{
    const a=media.current, b=standby.current;
    return ()=>{
      queueMicrotask(()=>{
        for (const deck of [a,b]) if (deck && deck!==media.current && deck!==standby.current) dsp.current?.release(deck);
      });
    };
  },[mediaKey,mixUrl]);
  useEffect(()=>()=>{dsp.current?.close();dsp.current=null;},[]);
  useLayoutEffect(()=>{
    for (const [player,deck,primary] of [[media.current,live.a,true],[standby.current,live.b,false]] as const) {
      if (!player || !dsp.current) continue;
      if (fxEnabled) dsp.current.attach(player);
      dsp.current.eq(player,fxEnabled ? deck : flatDeck);
      if (primary && (!standby.current || standby.current.paused)) dsp.current.level(player, volume * deck.level);
      if (!primary && player.paused) dsp.current.level(player, 0);
    }
  },[fxEnabled,live,volume,muted,mediaKey,mixUrl]);
  useEffect(()=>{
    const player = media.current;
    if (!loopHere || !player) return;
    const wrap = () => {
      if (player.paused || player.seeking) return;
      const target = loopTarget(player.currentTime,loopHere.start,loopHere.end,player.duration);
      if (target !== null) player.currentTime=target;
    };
    const timer = setInterval(wrap,40);
    player.addEventListener('timeupdate',wrap);
    return ()=>{clearInterval(timer);player.removeEventListener('timeupdate',wrap);};
  },[loopHere,mediaKey]);
  useLayoutEffect(()=>{
    const main = media.current, incoming = standby.current;
    if (!mix || !main || !incoming || !mixUrl || !mixNext) return;
    let active = true;
    const finish = (ended = false) => {
      if (!active || media.current !== main || standby.current !== incoming || completedDeck.current === main ||
        incoming.paused || incoming.ended || incoming.error || incoming.readyState < 3 || incoming.seeking ||
        (!ended && (main.paused || main.ended || main.seeking))) return false;
      completedDeck.current = main;
      promotedDeck.current = incoming;
      autoplayTrackId.current = mixNext.id;
      setLive(state=>state.fader == null ? state : {...state,fader:null});
      setActiveIndex(library.findIndex(t=>t.id===mixNext.id));
      if (!ended) main.pause();
      return true;
    };
    const dispose = crossfade(main,incoming,mix.seconds,()=>controls.current,()=>media.current===incoming,
      {...mix,grid:()=>beatGridRef.current,live:()=>controls.current.live,
        level:(deck,level)=>dsp.current?.level(deck,level) ?? false,onComplete:()=>{finish();}});
    const cancel = () => {
      if (!active) return;
      active = false;
      if (completeFade.current === finish) completeFade.current = null;
      dispose();
    };
    completeFade.current = finish;
    cancelFade.current = cancel;
    return () => { cancel(); if (cancelFade.current === cancel) cancelFade.current = null; };
  },[mix,mixUrl,mediaKey,mixNext,library]);
  const sessionSnapshot=useRef({id:activeTrack.id,queue:library.map(t=>t.id),shuffle,repeat,albumMode,origin:playbackOrigin,quality:source?.quality||undefined,provider:source?.provider});
  useLayoutEffect(()=>{sessionSnapshot.current={id:activeTrack.id,queue:library.map(t=>t.id).slice(0,80),shuffle,repeat,albumMode,origin:playbackOrigin,quality:source?.quality||undefined,provider:source?.provider};});
  useEffect(()=>{
    const player=media.current;if(preview||hasVideo||!player)return;
    return attachMusicSession(player,()=>sessionSnapshot.current,{restored:settings?.trackId===activeTrack.id&&restored,playing:playing||settings?.resumePlaying===true,
      onBlocked:()=>setSourceIssue('برای ادامهٔ شنیدن، یک بار دکمهٔ پخش را بزن؛ آهنگ از همین‌جا ادامه پیدا می‌کند.')});
  // Read current controls from the ref; volume/progress renders must not reattach the audio session.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[activeTrack.id,mediaKey,preview,hasVideo]);
  const nativeQueue = useMemo(()=>JSON.stringify(library.filter(t=>t.kind==='track').slice(0,100).flatMap(t=>{
    const candidates=uniqueSources(t.sources),s=candidates[preferredSourceIndex(candidates,t.kind)];
    return s?[{id:t.id,url:musicPlaybackUrl(t.id,s.url),title:t.persianTitle||t.title,artist:t.artists.map(a=>a.name).join(' · ')}]:[];
  })),[library]);
  useEffect(()=>{
    if(preview)return;
    const restore=(event:Event)=>{const id=(event as CustomEvent<{id?:string}>).detail?.id;const index=library.findIndex(t=>t.id===id);if(index>=0&&index!==activeIndex)chooseTrack(index,false);};
    window.addEventListener('sarvnema:native-resume',restore);
    return()=>window.removeEventListener('sarvnema:native-resume',restore);
  // The native handoff must select without autoplay; it restores the current native clock once ready.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[library,activeIndex,preview]);
  useMediaWarmup(media, preview ? undefined : mediaKey);
  const failureHandler = useRef<(player: HTMLMediaElement) => void>(() => {});

  useLayoutEffect(() => { failureHandler.current = handleMediaError; });
  useLayoutEffect(() => {
    const player = media.current;
    if (preview || !player) return;
    let active = true, notified = false;
    const failed = () => { if (active && !notified) { notified = true; failureHandler.current(player); } };
    player.addEventListener("error", failed);
    // A persistent portal can attach after a fast 404/503 has already fired.
    // Native media state must still surface recovery in that case.
    if (player.error) queueMicrotask(failed);
    return () => { active = false; player.removeEventListener("error", failed); };
  }, [mediaKey, preview]);

  useLayoutEffect(() => {
    failedSources.current.clear(); pendingSeek.current = settings?.trackId===activeTrack.id?settings.position??null:null;
  }, [activeTrack.id,settings?.trackId,settings?.position]);

  useEffect(() => {
    if (preview || compatibilityChecked.current === activeTrack.id) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      compatibilityChecked.current = activeTrack.id;
      const next = compatibleMediaIndex(streams, sourceIndex, media.current, navigator.userAgent, !hasVideo);
      if (next !== sourceIndex) { setSourceIndex(next); setUseDirectSource(false); }
    });
    return () => { active = false; };
  }, [activeTrack.id, streams, sourceIndex, hasVideo, preview]);

  const requestKey = track.id + ':' + playRequest;
  const [requestedId, setRequestedId] = useState(requestKey);
  if (requestedId !== requestKey) {
    setRequestedId(requestKey);
    setMix(null);
    setLoop(null);
    setLive(neutralMixer);
    setFxEnabled(false);
    setActiveIndex(Math.max(0,allTracks.findIndex(t=>t.id===track.id)));
  }

  const [loadedId, setLoadedId] = useState(activeTrack.id);
  if (loadedId !== activeTrack.id) {
    setLoadedId(activeTrack.id);
    setSourceIndex(defaultSourceIndex);
    setCurrentTime(0);
    setDuration(0);
    setBuffered(0);
    setPlaying(false);
    setUseDirectSource(false);
    setTerminalError(false);
    setSourceIssue("");
  }

  const [appliedSettings, setAppliedSettings] = useState(settings);
  if (appliedSettings !== settings) {
    setAppliedSettings(settings);
    if (settings) {
      setSourceIndex(defaultSourceIndex);
      setVolume(settings.volume); setMuted(settings.muted); setRate(settings.rate);
      setShuffle(settings.shuffle); setRepeat(settings.repeat);
      if (settings.mix) setMix(settings.mix);
    }
  }
  useLayoutEffect(() => { onReady?.(); }, [onReady]);

  const lyricsKey = `${activeTrack.id}:${lyricsAutoOpen}`;
  const [previousLyricsKey, setPreviousLyricsKey] = useState(lyricsKey);
  if (previousLyricsKey !== lyricsKey) {
    setPreviousLyricsKey(lyricsKey);
    setLyricsOpen(lyricsAutoOpen);
  }

  useEffect(() => {
    if (autoplayTrackId.current !== activeTrack.id) return;
    const player = media.current;
    if (!player) return;
    // The incoming deck already emitted play/playing before it was promoted.
    // Keep its playhead and publish the new metadata just once.
    if (mix && !player.paused) {
      queueMicrotask(()=>{
        if (media.current !== player || player.paused || autoplayTrackId.current !== activeTrack.id) return;
        handlePlay();
        syncProgress();
        recordMusicHistory('played',activeTrack);
      });
      return;
    }
    const start = () => {
      if (autoplayTrackId.current !== activeTrack.id) return;
      void player.play().catch(error => {if(media.current!==player)return;setPlaying(false);if(error?.name==='NotAllowedError')setSourceIssue('برای ادامهٔ شنیدن، یک بار دکمهٔ پخش را بزن.');});
    };
    start(); // play() initiates loading; waiting for canplay can stall metadata-only Safari audio.
  // Only react to a source handoff, not to progress updates.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTrack.id, mediaKey]);

  useEffect(() => {
    if (!playRequest || playRequest === handledPlayRequest.current) return;
    handledPlayRequest.current = playRequest;
    const requestedIndex=library.findIndex(item=>item.id===track.id);
    if(requestedIndex>=0&&requestedIndex!==activeIndex){
      autoplayTrackId.current=track.id;
      queueMicrotask(()=>setActiveIndex(requestedIndex));
      return;
    }
    autoplayTrackId.current = activeTrack.id;

    const player = media.current;
    if (!player) return;

    const start = () => {
      if (autoplayTrackId.current !== activeTrack.id) return;
      void player.play().catch(error => {if(media.current!==player)return;setPlaying(false);if(error?.name==='NotAllowedError')setSourceIssue('برای ادامهٔ شنیدن، یک بار دکمهٔ پخش را بزن.');});
    };

    start();
  }, [activeTrack.id, playRequest, mediaKey, library, track.id, activeIndex]);

  useEffect(() => {
    if(settings?.position!=null&&settings.trackId===activeTrack.id)return;
    let saved: string | null = null;
    try { saved = window.localStorage.getItem(PLAYBACK_KEY); } catch { return; }
    if (!saved || !media.current) return;
    try {
      const state = JSON.parse(saved) as { id?: string; time?: number; sourceUrl?: string };
      if (state.id === activeTrack.id && state.time && (!state.sourceUrl || state.sourceUrl === source?.url)) {
        if (media.current !== promotedDeck.current) media.current.currentTime = state.time;
      }
    } catch {
      // Old or malformed client state must never affect playback.
    }
  }, [activeTrack.id, source?.url,settings?.position,settings?.trackId]);

  useEffect(() => {
    const player = media.current;
    if (!player) return;
    player.muted = muted;
    if (!dsp.current?.level(player,volume*controls.current.live.a.level)) player.volume=volume*controls.current.live.a.level;
    player.playbackRate = rate;
    if ("preservesPitch" in player) player.preservesPitch = !toneShift;
  }, [activeTrack.id, muted, mediaKey, rate, volume, toneShift]);

  useEffect(() => {
    const player = media.current;
    if (!player || preview) return;
    const detach = !hasVideo ? attachMusicLockScreen(player,navigator) : undefined;
    if (!("mediaSession" in navigator)) return detach;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: activeTrack.persianTitle || activeTrack.title,
      artist: activeTrack.artists.map((artist) => artist.name).join(" · "),
      album: activeTrack.category || "SarvNema Music",
      artwork: activeTrack.coverUrl ? [{ src: activeTrack.coverUrl, sizes: "512x512", type: "image/jpeg" }] : [],
    });
    const handlers: Partial<Record<MediaSessionAction,MediaSessionActionHandler>> = {
      play: () => { markMusicIntent(player,true);if(dsp.current)void dsp.current.unlock();void player.play().catch(() => {}); }, pause: () => {markMusicIntent(player,false);player.pause();},
      seekto: e => { if (typeof e.seekTime === 'number') seek(e.seekTime); },
      seekbackward: e => seek(Math.max(0, player.currentTime - (e.seekOffset ?? 10))),
      seekforward: e => seek(Math.min(player.duration || 0, player.currentTime + (e.seekOffset ?? 10))),
      previoustrack: previous, nexttrack: () => next(),
    };
    const registered: MediaSessionAction[] = [];
    for (const action of Object.keys(handlers) as MediaSessionAction[]) {
      try { navigator.mediaSession.setActionHandler(action,handlers[action]!); registered.push(action); } catch { /* Per-action OS support varies. */ }
    }
    return () => {
      for (const action of registered) navigator.mediaSession.setActionHandler(action, null);
      detach?.();
    };
  // Media Session needs the latest commands, not an extra player abstraction.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTrack.id, mediaKey, preview, hasVideo, library, shuffle, repeat, playing]);

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    const player = media.current;
    const target = event.target;
    if (!player || !source || preview || !(target instanceof Element)) return;
    const action = musicShortcut(event);
    if (!action || !musicKeyboardTarget(player, target, event.key)) return;
    const announce = (message: string) => {
      window.clearTimeout(feedbackTimer.current);
      setKeyFeedback(message);
      feedbackTimer.current = window.setTimeout(() => setKeyFeedback(""), 1100);
    };
    event.preventDefault();
    switch (action.type) {
      case "play":
        announce(player.paused ? "پخش" : "مکث");
        void togglePlayback();
        break;
      case "mute":
        setMuted(!muted);
        announce(muted ? "صدا وصل شد" : "بی‌صدا");
        break;
      case "volume": {
        const percent = Math.min(100, Math.max(0, Math.round(volume * 100) + action.value));
        setVolume(percent / 100);
        setMuted(false);
        announce(`صدا ${percent.toLocaleString("fa-IR")}٪`);
        break;
      }
      case "seek":
      case "percent": {
        const position = musicShortcutPosition(action.type, action.value, player.currentTime, player.duration);
        if (position === null) return;
        seek(position);
        announce(formatTime(position));
        break;
      }
      case "rate": {
        const speed = adjacentMusicRate(rate, action.value);
        changeSpeed(speed);
        announce(`${speed}×`);
        break;
      }
      case "next":
        if (!nextTrack && !(shuffle && library.length > 1)) return announce("پایان صف پخش");
        next();
        announce("آهنگ بعدی");
        break;
      case "previous":
        if (!activeIndex && repeat !== "all") return announce("ابتدای صف پخش");
        chooseTrack(activeIndex > 0 ? activeIndex - 1 : library.length - 1);
        announce("آهنگ قبلی");
        break;
      case "help":
        setKeysOpen(true);
        break;
    }
  });
  useEffect(() => {
    if (preview) return;
    const keydown = (event: KeyboardEvent) => handleShortcut(event);
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("keydown", keydown);
      window.clearTimeout(feedbackTimer.current);
    };
  }, [preview]);

  if (!source) return <div className="music-player music-player-unavailable">No playable source is available for this release yet.</div>;

  function syncProgress() {
    const player = media.current;
    if (!player) return;
    const nextDuration = Number.isFinite(player.duration) ? player.duration : 0;
    const nextBuffered = player.buffered.length ? player.buffered.end(player.buffered.length - 1) : 0;
    setCurrentTime(player.currentTime || 0);
    setDuration(nextDuration);
    setBuffered(nextBuffered);
    try { window.localStorage.setItem(PLAYBACK_KEY, JSON.stringify({ id: activeTrack.id, time: player.currentTime, sourceUrl: source.url, updatedAt: Date.now() })); } catch { /* Playback works with storage disabled. */ }
  }

  async function togglePlayback() {
    if (preview) {
      activatePreview(activeTrack);
      return;
    }
    const player = media.current;
    if (!player) return;
    if (terminalError || player.error) { retrySource(); return; }
    if (player.paused) {
      autoplayTrackId.current = activeTrack.id;
      if(dsp.current)void dsp.current.unlock();
      try { await player.play(); } catch (error) { setPlaying(false); if ((error as { name?: string }).name === "NotAllowedError") setSourceIssue("برای شروع پخش، یک بار دیگر دکمهٔ پخش را بزن."); }
    } else { autoplayTrackId.current = null; markMusicIntent(player,false);player.pause(); }
  }

  function handlePlay() {
    autoplayTrackId.current = null;
    setPlaying(true);
    setSourceIssue(""); setTerminalError(false);
    onTrackPlay?.(activeTrack);
  }

  function seek(value: number) {
    const player = media.current;
    if (!player || !Number.isFinite(player.duration)) return;
    player.currentTime = value;
    setCurrentTime(value);
    syncProgress();
  }

  function chooseTrack(index: number, autoplay = playing) {
    const nextIndex = Math.max(0, Math.min(library.length - 1, index));
    if (preview && autoplay) { activatePreview(library[nextIndex]); return; }
    if (nextIndex === activeIndex) {
      if (autoplay) {
        autoplayTrackId.current = activeTrack.id;
        const player = media.current;
        if (player?.readyState && player.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
          autoplayTrackId.current = null;
          void player.play().catch(() => setPlaying(false));
        }
      }
      return;
    }
    cancelFade.current?.();
    autoplayTrackId.current = autoplay ? library[nextIndex]?.id ?? null : null;
    setActiveIndex(nextIndex);
    setQueueOpen(false);
  }

  function activatePreview(selected: MusicTrack, mix?: Mix) {
    onActivate?.(selected, { trackId: selected.id, sourceUrl: selected.id === activeTrack.id ? source?.url : undefined, volume, muted, rate, shuffle: mix ? false : shuffle, repeat: mix ? 'off' : repeat, mix });
  }

  function changeMix(selection: Mix | null) {
    cancelFade.current?.();
    // Reconfiguring an overlap keeps the primary deck, but the next track
    // should still begin at its start when the new timer eventually fires.
    const incoming = standby.current;
    if (incoming && incoming !== media.current) {
      incoming.pause();
      if (incoming.currentTime > 0) incoming.currentTime = 0;
    }
    setMix(selection);
    if (!selection) {
      setLoop(null);
      setLive(neutralMixer);
      setFxEnabled(false);
      setActiveIndex(Math.max(0,allTracks.findIndex(t=>t.id===activeTrack.id)));
      return;
    }
    setShuffle(false);
    setRepeat('off');
    setQueueOpen(false);
    const chosen = mixTracks(mixable,selection);
    if (preview && chosen[0]) { activatePreview(chosen[0],selection); return; }
    const currentIndex = chosen.findIndex(t=>t.id===activeTrack.id);
    if (mix && currentIndex >= 0) {
      setActiveIndex(currentIndex);
      return;
    }
    setActiveIndex(0);
    if (chosen[0]?.id === activeTrack.id) chooseTrack(activeIndex,true);
    else autoplayTrackId.current = chosen[0]?.id ?? null;
  }

  function previous() {
    if ((media.current?.currentTime ?? 0) > 4) return seek(0);
    chooseTrack(activeIndex > 0 ? activeIndex - 1 : repeat === "all" ? library.length - 1 : 0);
  }

  function next(autoplay = playing) {
    if (shuffle && library.length > 1) {
      const candidates = library.map((_, index) => index).filter((index) => index !== activeIndex);
      chooseTrack(candidates[Math.floor(Math.random() * candidates.length)] ?? activeIndex, autoplay);
      return;
    }
    if (activeIndex < library.length - 1) chooseTrack(activeIndex + 1, autoplay);
    else if (repeat === "all") chooseTrack(0, autoplay);
    else setPlaying(false);
  }

  function onEnded(event: {currentTarget:HTMLMediaElement}) {
    if (event.currentTarget !== media.current || completedDeck.current === event.currentTarget) return;
    if (completeFade.current?.(true)) return;
    if (loopHere) {
      const target=loopTarget(event.currentTarget.duration,loopHere.start,loopHere.end,event.currentTarget.duration);
      if (target!==null) {event.currentTarget.currentTime=target;void event.currentTarget.play().catch(()=>{});return;}
    }
    if (repeat === "one" && media.current) {
      media.current.currentTime = 0;
      void media.current.play().catch(() => undefined);
      return;
    }
    next(true);
  }

  function handleMediaError(player: HTMLMediaElement) {
    if (player !== media.current) return;
    const resume = playing || autoplayTrackId.current === activeTrack.id;
    pendingSeek.current = media.current?.currentTime || currentTime || null;
    const directAllowed = source?.provider !== "melodify" && source?.provider !== "sarvnema-hosted" && source?.url && (source.url.startsWith("https:") || window.location.protocol !== "https:");
    if (!useDirectSource && directAllowed) {
      setSourceIssue("در حال امتحان منبع اصلی…");
      if(resume)autoplayTrackId.current=activeTrack.id;
      setUseDirectSource(true);
      return;
    }
    if (source?.url) failedSources.current.add(source.url);
    const nextIndex = nextUntriedMusicSource(streams, sourceIndex, failedSources.current);
    if (nextIndex >= 0) {
      setSourceIssue("این نسخه در دسترس نیست؛ منبع دیگری را امتحان می‌کنیم…");
      if(resume)autoplayTrackId.current=activeTrack.id;
      setSourceIndex(nextIndex);
      setUseDirectSource(false);
      return;
    }
    setTerminalError(true);
    autoplayTrackId.current=null;
    setSourceIssue(source?.provider === "melodify" ? "نسخهٔ آرشیو این آهنگ فعلاً در دسترس نیست. پخش را تازه کن یا منبع دیگری انتخاب کن." : "این نسخه پخش نشد؛ مشکل می‌تواند از منبع یا قالب فایل باشد. دوباره تلاش کن یا نسخهٔ دیگری انتخاب کن.");
    setPlaying(false);
  }

  function retrySource() {
    failedSources.current.clear();
    pendingSeek.current = media.current?.currentTime || currentTime || null;
    autoplayTrackId.current = activeTrack.id;
    setTerminalError(false); setSourceIssue(""); setUseDirectSource(false);
    setSourceRevision(value => value + 1);
  }

  function handleLoadedMetadata() {
    const player = media.current;
    if (player && pendingSeek.current != null && Number.isFinite(player.duration)) {
      player.currentTime = Math.min(pendingSeek.current, Math.max(0, player.duration - .1)); pendingSeek.current = null;
    }
    syncProgress();
  }

  function toggleLiked() {
    try {
      const saved = new Set<string>(JSON.parse(window.localStorage.getItem(LIKES_KEY) ?? "[]"));
      if (saved.has(activeTrack.id)) saved.delete(activeTrack.id); else saved.add(activeTrack.id);
      window.localStorage.setItem(LIKES_KEY, JSON.stringify([...saved]));
      window.dispatchEvent(new Event("sarvnema-music-likes"));
    } catch {
      // Likes are optional when browser storage is unavailable.
    }
  }

  return (
    <section className={`music-player music-player-pro ${hasVideo ? "music-player-video" : "music-player-audio"} ${albumMode&&!compact ? albumStyles.album : ''}`} dir="auto" data-playing={playing}>
      {!preview && <span role="status" aria-atomic="true" dir="auto" className={keyStyles.feedback}>{keyFeedback}</span>}
      {hasVideo ? (
        <div className="music-player-video-stage">
          {preview ? <div className="music-player-video-frame" style={{ background: `#020203 url(${JSON.stringify(activeTrack.coverUrl ?? "")}) center / contain no-repeat` }} /> : <video data-analytics-media="video" data-analytics-id={`music:${activeTrack.id}`} data-analytics-provider={source?.provider || "unknown"} key={mediaKey} ref={media as RefObject<HTMLVideoElement>} className="music-player-video-frame" poster={mirroredImageUrl(activeTrack.coverUrl ?? undefined)} preload="metadata" playsInline src={playbackUrl} onTimeUpdate={syncProgress} onProgress={syncProgress} onLoadedMetadata={handleLoadedMetadata} onCanPlay={() => { setSourceIssue(""); setTerminalError(false); }} onPlay={handlePlay} onPlaying={()=>recordMusicHistory('played',activeTrack)} onPause={() => setPlaying(false)} onEnded={onEnded} />}
          <button className={`music-video-play-overlay ${playing ? "is-playing" : ""}`} type="button" onClick={togglePlayback} aria-label={playing ? "Pause video" : "Play video"}>{playing ? <Pause size={23} fill="currentColor" /> : <Play size={25} fill="currentColor" />}</button>
          <span className="music-video-quality">{source.quality || "Video"}</span>
        </div>
      ) : !preview ? (<>
        <audio data-native-queue={nativeQueue} data-native-repeat={repeat} data-native-shuffle={shuffle ? "true" : "false"} data-analytics-media="audio" data-analytics-id={`music:${activeTrack.id}`} data-analytics-provider={source?.provider || "unknown"} key={mediaKey} ref={media as RefObject<HTMLAudioElement>} preload="metadata" src={playbackUrl} onTimeUpdate={syncProgress} onProgress={syncProgress} onLoadedMetadata={handleLoadedMetadata} onCanPlay={() => { setSourceIssue(""); setTerminalError(false); }} onPlay={handlePlay} onPlaying={()=>recordMusicHistory('played',activeTrack)} onPause={() => setPlaying(false)} onEnded={onEnded} />
        {mixUrl && <audio hidden data-automix-incoming key={`${mixUrl}:${sourceRevision}`} ref={standby} preload="auto" src={mixUrl}/>}
      </>) : null}

      <div className="music-player-shell" data-playing={playing}>
        <div className={`music-player-art ${playing ? "is-spinning" : ""}`} data-yalda-player-art style={activeTrack.coverUrl ? { backgroundImage: `url(${mirroredImageUrl(activeTrack.coverUrl)})` } : undefined}><YaldaOrnament id={activeTrack.id}/></div>
        <div className="music-player-now" dir="auto"><span>{playing && !hasVideo && <i className={albumStyles.meter} aria-hidden="true"><b/><b/><b/><b/></i>}{activeTrack.kind === "video" ? "موزیک‌ویدیو" : playing ? "در حال پخش" : "آهنگ"}</span><strong>{activeTrack.persianTitle || activeTrack.title}</strong><small>{activeTrack.artists.map((artist, index) => <span key={artist.slug}>{index > 0 && " · "}<Link href={`/music/artists/${encodeURIComponent(artist.slug)}`}>{artist.name}</Link></span>)}</small><button className={`music-lyrics-toggle ${lyricsOpen ? "is-active" : ""}`} type="button" onClick={() => { setQueueOpen(false); setSettingsOpen(false); setLyricsOpen((value) => !value); }}><Captions size={14} /> متن آهنگ</button></div>
        <div className="music-player-actions" style={{display:'flex',alignItems:'center',gap:4}}>
          {!preview && !mobile && !compact && <button className="music-icon-button" type="button" aria-label="میانبرهای صفحه‌کلید موسیقی" title="میانبرهای صفحه‌کلید (?)" aria-keyshortcuts="Shift+/" aria-haspopup="dialog" onClick={() => setKeysOpen(true)}><Keyboard size={18} /></button>}
          {!preview&&<ContentShare kind="music" id={activeTrack.id} title={activeTrack.persianTitle||activeTrack.title} artist={activeTrack.artists.map(a=>a.name).join('، ')} cover={mirroredImageUrl(activeTrack.coverUrl||undefined)} audioSource={hasVideo?undefined:musicPlaybackUrl(activeTrack.id,source.url)} downloadHref={downloadGateUrl({url:source.url,musicId:activeTrack.id,title:activeTrack.persianTitle||activeTrack.title,quality:source.quality||source.label})}/>}
        <button className={`music-icon-button ${liked ? "is-active" : ""}`} type="button" onClick={toggleLiked} aria-label={liked ? "Remove from liked songs" : "Add to liked songs"}><Heart size={18} fill={liked ? "currentColor" : "none"} /></button>
        </div>
        {(() => { const downloadSource = activeTrack.sources.find((item) => item.kind === "download") ?? source; return <a className="music-download" href={downloadGateUrl({ url: downloadSource.url, musicId: activeTrack.id, title: activeTrack.title, quality: downloadSource.quality || downloadSource.label })} target="_blank" rel="noreferrer"><Download size={16} /> دانلود</a>; })()}
      </div>

      {!hasVideo && !preview && !compact && <div className={albumStyles.soundTools}>
        <AutoMix tracks={mixable} mix={mix} onChange={changeMix}
          activeId={activeTrack.id} position={currentTime} duration={duration} estimates={beatEstimates}
          live={live} onLive={value=>{
            setLive(value);
            const main=media.current;
            if(standby.current && !standby.current.paused) return; // The fade owns both decks.
            if(main && !dsp.current?.level(main,volume*value.a.level)) main.volume=volume*value.a.level;
          }} loop={loopHere} onLoop={setLoop}
          fxEnabled={fxEnabled && !useDirectSource} enableFx={async()=>{
            const main=media.current;
            if (!main || useDirectSource || hasVideo) return false;
            dsp.current ??= new DjAudio();
            if (!await dsp.current.unlock() || main!==media.current || !dsp.current.attach(main)) return false;
            setFxEnabled(true);
            return true;
          }}
          detectBeat={(item,signal)=>{
            const url=mixSource(item);
            return url ? analyzeBeatSample(url,signal) : Promise.resolve(null);
          }}/>
        <details className={albumStyles.fx}><summary>FX · افکت صدا</summary><div role="group" aria-label="افکت سرعت و زیر و بمی">
        {([[1,"طبیعی"],[.88,"آهسته و بم"],[1.12,"تند و زیر"]] as const).map(([value,name])=><button key={name} type="button" aria-pressed={rate===value && toneShift===(value!==1)} onClick={()=>{setToneShift(value!==1);setRate(value);}}>{name}</button>)}
      </div></details></div>}
      {sourceIssue && <div className="music-player-source-issue" role="status"><p>{sourceIssue}</p>{terminalError && <div className="playback-help-actions"><button type="button" onClick={retrySource}><RotateCw size={16} /> تازه‌سازی پخش</button>{streams.length > 1 && <button type="button" onClick={() => setSettingsOpen(true)}>انتخاب منبع</button>}{library.length > 1 && <button type="button" onClick={() => chooseTrack((activeIndex + 1) % library.length, true)}>قطعهٔ بعدی</button>}</div>}</div>}

      <MusicLyrics key={activeTrack.id} trackId={activeTrack.id} title={activeTrack.persianTitle || activeTrack.title} artist={activeTrack.artists.map((item) => item.name).join(" · ")} currentTime={currentTime} duration={duration} open={lyricsOpen || (immersive && !mobile)} immersive={immersive} onSeek={seek} onClose={() => setLyricsOpen(false)} />

      <div className="music-player-transport">
        <button className={`music-icon-button ${shuffle ? "is-active" : ""}`} type="button" disabled={!!mix} onClick={() => setShuffle((value) => !value)} aria-label="Shuffle"><Shuffle size={17} /></button>
        <button className="music-icon-button" type="button" onClick={previous} aria-label="Previous"><SkipBack size={20} fill="currentColor" /></button>
        <button className="music-play-toggle" type="button" onClick={togglePlayback} aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>
        <button className="music-icon-button" type="button" onClick={() => next()} aria-label="Next"><SkipForward size={20} fill="currentColor" /></button>
        <button className={`music-icon-button ${repeat !== "off" ? "is-active" : ""}`} type="button" onClick={() => setRepeat((value) => value === "off" ? "all" : value === "all" && !mix ? "one" : "off")} aria-label={`Repeat ${repeat}`}><Repeat2 size={17} />{repeat === "one" && <small>1</small>}</button>
        {inline && (() => { const partyMedia = musicPartyMedia(activeTrack); return partyMedia && <div className="music-player-together"><WatchTogetherLauncher locale="fa" placement="inline" experience="listen" media={partyMedia} /></div>; })()}
      </div>

      <div className="music-player-controls">
        <span>{formatTime(currentTime)}</span>
        <div className="music-progress-wrap" style={{ "--music-progress": `${percent(currentTime, duration)}%` } as CSSProperties}><span className="music-progress-buffer" style={{ width: `${percent(buffered, duration)}%` }} /><input aria-label="Seek" type="range" min="0" max={duration || 0} value={Math.min(currentTime, duration || 0)} step="0.1" onChange={(event) => seek(Number(event.target.value))} /></div>
        <span>{formatTime(duration)}</span>
        <label className="music-source"><select aria-label={hasVideo ? "Video quality" : "Audio quality"} value={source.url} onChange={(event) => { setSourceIssue(""); setUseDirectSource(false); setSourceIndex(Math.max(0, streams.findIndex((item) => item.url === event.target.value))); }}>{streams.map((item) => <option value={item.url} key={item.url}>{item.quality || item.label}</option>)}</select></label>
        <label className="music-volume"><button type="button" onClick={() => setMuted((value) => !value)} aria-label={muted ? "Unmute" : "Mute"}>{muted ? <VolumeX size={15} /> : <Volume2 size={15} />}</button><input aria-label="Volume" type="range" min="0" max="1" step="0.05" value={volume} onChange={(event) => setVolume(Number(event.target.value))} /></label>
        <label className="music-rate"><select aria-label="Playback speed" value={rate} onChange={(event) => changeSpeed(Number(event.target.value))}>{MUSIC_RATES.map((value) => <option key={value} value={value}>{value}×</option>)}</select></label>
        <button className="music-icon-button music-mobile-settings" type="button" onClick={() => { setQueueOpen(false); setLyricsOpen(false); setSettingsOpen(true); }} aria-label="تنظیمات پخش موسیقی"><Settings size={20} /></button>
        <button className={`music-icon-button ${queueOpen ? "is-active" : ""}`} type="button" onClick={() => { setLyricsOpen(false); setSettingsOpen(false); setQueueOpen((value) => !value); }} aria-label="Listening queue"><ListMusic size={18} /></button>
      </div>

      <ResponsiveDialog open={keysOpen} onClose={() => setKeysOpen(false)} title="میانبرهای صفحه‌کلید موسیقی" theme="music" closeLabel="بستن راهنما">
        <dl className={keyStyles.help}>{shortcutHelp.map(([keys, label]) => (
          <div key={keys}><dt>{label}</dt><dd><kbd dir="ltr">{keys}</kbd></dd></div>
        ))}</dl>
      </ResponsiveDialog>
      <ResponsiveDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} title="تنظیمات پخش موسیقی" description={activeTrack.persianTitle || activeTrack.title} theme="music" closeLabel="بستن تنظیمات موسیقی">
        <div className="media-settings-form">
          <label>کیفیت پخش<select value={source.url} onChange={event => { failedSources.current.delete(event.target.value); setTerminalError(false); setSourceIssue(""); setUseDirectSource(false); setSourceIndex(Math.max(0, streams.findIndex(item => item.url === event.target.value))); setSourceRevision(value => value + 1); }}>{streams.map(item => <option value={item.url} key={item.url}>{item.quality || item.label}</option>)}</select></label>
          <label>سرعت پخش<select value={rate} onChange={event => changeSpeed(Number(event.target.value))}>{(toneShift ? [.75,.88,1,1.12,1.25,1.5,2] : [.75,1,1.25,1.5,2]).map(value => <option key={value} value={value}>{value}×</option>)}</select></label>
          <label>بلندی صدا<input aria-label="بلندی صدا" type="range" min="0" max="1" step="0.05" value={volume} onChange={event => setVolume(Number(event.target.value))} /></label>
          <button type="button" onClick={() => setMuted(value => !value)}>{muted ? "وصل‌کردن صدا" : "بی‌صدا کردن"}</button>
        </div>
      </ResponsiveDialog>
      {(queueOpen || (immersive && !mobile)) && <ResponsiveDialog open mobileOnly onClose={() => setQueueOpen(false)} title="صف پخش" description={`${library.length.toLocaleString("fa-IR")} آهنگ`} theme="music" closeLabel="بستن صف پخش"><aside className="music-player-queue" aria-label="Listening queue"><header><span><ListMusic size={16} /><strong>صف پخش</strong><small>{library.length.toLocaleString("fa-IR")} آهنگ</small></span>{!immersive && <button className="music-icon-button" type="button" onClick={() => setQueueOpen(false)} aria-label="Close queue"><X size={16} /></button>}</header><ol>{library.map((item, index) => <li className={index === activeIndex ? "is-active" : ""} key={item.id}><button type="button" onClick={() => chooseTrack(index, true)}>{item.coverUrl ? <img src={mirroredImageUrl(item.coverUrl)} alt="" loading="lazy" /> : <span />}{index === activeIndex && playing ? <i className="music-equalizer"><b /><b /><b /></i> : <em>{String(index + 1).padStart(2, "0")}</em>}<span><strong>{item.persianTitle || item.title}</strong><small>{item.artists.map((artist) => artist.name).join(" · ")}</small></span></button></li>)}</ol></aside></ResponsiveDialog>}
    </section>
  );
}

function mixSource(track: MusicTrack) {
  const candidates = uniqueSources(track.sources);
  const preferred = candidates[preferredSourceIndex(candidates,track.kind)];
  if (!preferred || /\.(?:mp4|mkv|webm)(?:$|\?)/i.test(preferred.url)) return null;
  return musicPlaybackUrl(track.id,preferred.url);
}

function uniqueSources(sources: MusicSource[]) {
  const seen = new Set<string>();
  return sources.filter((source) => source.available !== false && source.playback !== false && source.url && !seen.has(source.url) && Boolean(seen.add(source.url)));
}

function musicPlaybackUrl(trackId: string, sourceUrl: string) {
  const local = uploadedMusicPath(sourceUrl);
  if (local) return local;
  return `/api/music/media?id=${encodeURIComponent(trackId)}&url=${encodeURIComponent(sourceUrl)}`;
}

function preferredSourceIndex(sources: MusicSource[], kind: MusicTrack["kind"]) {
  if (!sources.length) return 0;
  if (kind !== "video") return Math.max(0, sources.findIndex((source) => source.kind === "stream" && source.available !== false));
  const rank = (source: MusicSource) => {
    const value = Number(source.quality?.match(/\d+/)?.[0] ?? source.url.match(/(?:^|[^\d])(1080|720|480|360)p/i)?.[1] ?? 0);
    if (source.available === false) return -1;
    if (value === 720) return 1000;
    if (value === 1080) return 900;
    if (value === 480) return 800;
    return source.kind === "stream" ? 700 : 600;
  };
  let winner = 0;
  for (let index = 1; index < sources.length; index += 1) if (rank(sources[index]) > rank(sources[winner])) winner = index;
  return winner;
}

function uniqueTracks(tracks: MusicTrack[]) {
  const seen = new Set<string>();
  return tracks.filter((track) => !seen.has(track.id) && Boolean(seen.add(track.id)));
}

function percent(value: number, total: number) { return total > 0 ? Math.min(100, Math.max(0, value / total * 100)) : 0; }
function formatTime(value: number) { if (!Number.isFinite(value)) return "0:00"; const minutes = Math.floor(value / 60); const seconds = Math.floor(value % 60).toString().padStart(2, "0"); return `${minutes}:${seconds}`; }

function readLiked(id: string) {
  try { return new Set<string>(JSON.parse(localStorage.getItem(LIKES_KEY) || "[]")).has(id); } catch { return false; }
}
function subscribeLikes(callback: () => void) {
  window.addEventListener("sarvnema-music-likes", callback);
  window.addEventListener("storage", callback);
  return () => { window.removeEventListener("sarvnema-music-likes", callback); window.removeEventListener("storage", callback); };
}

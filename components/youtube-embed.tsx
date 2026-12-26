"use client";

import { useEffect, useRef } from "react";

export type YouTubeState = "starting" | "ready" | "playing" | "slow" | "manual" | "missing" | "restricted" | "failed";
type Event = { data: number };
type YouTubeApi = {
  Player: new (frame: HTMLIFrameElement, config: { events: {
    onReady(): void; onError(e: Event): void; onStateChange(e: Event): void; onAutoplayBlocked(): void;
  } }) => { destroy(): void };
};
type Browser = Window & { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void };
let loading: Promise<YouTubeApi> | undefined;

// The iframe can still play when an extension blocks the optional event API.
function loadPlayerApi() {
  const page = window as Browser;
  if (page.YT?.Player) return Promise.resolve(page.YT);
  if (loading) return loading;
  loading = new Promise<YouTubeApi>((resolve, reject) => {
    const script = document.createElement("script");
    const previous = page.onYouTubeIframeAPIReady;
    const finish = () => {
      clearTimeout(timer);
      if (page.onYouTubeIframeAPIReady === ready) page.onYouTubeIframeAPIReady = previous;
      if (page.YT?.Player) resolve(page.YT);
      else {
        script.remove();
        loading = undefined;
        reject(Error("YouTube event API unavailable"));
      }
    };
    const ready = () => { finish(); previous?.(); };
    const timer = setTimeout(finish, 15000);
    page.onYouTubeIframeAPIReady = ready;
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = finish;
    document.head.appendChild(script);
  });
  return loading;
}

export function YouTubeEmbed({ id, title, standard, onState }: {
  id: string; title: string; standard: boolean; onState: (state: YouTubeState) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let active = true;
    let player: InstanceType<YouTubeApi["Player"]> | undefined;
    const frame = document.createElement("iframe");
    const params = new URLSearchParams({ rel: "0", playsinline: "1", autoplay: "1", enablejsapi: "1", origin: window.location.origin });
    frame.title = title;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    frame.allowFullscreen = true;
    frame.src = (standard ? "https://www.youtube.com" : "https://www.youtube-nocookie.com") + "/embed/" + id + "?" + params;
    const timeout = setTimeout(() => { if (active) onState("slow"); }, 12000);
    const report = (state: YouTubeState) => {
      clearTimeout(timeout);
      if (active) onState(state);
    };
    frame.onerror = () => report("failed");
    container.replaceChildren(frame);
    void loadPlayerApi().then(api => {
      if (!active) return;
      player = new api.Player(frame, { events: {
        onReady: () => report("ready"),
        onAutoplayBlocked: () => report("manual"),
        onStateChange: ({ data }) => { if (data === 1) report("playing"); },
        onError: ({ data }) => report(data === 100 ? "missing" : data === 101 || data === 150 ? "restricted" : "failed"),
      } });
    }).catch(() => { /* Keep the native iframe and its controls available. */ });
    return () => {
      active = false;
      clearTimeout(timeout);
      player?.destroy();
      container.replaceChildren();
    };
  }, [id, title, standard, onState]);
  return <div ref={host} style={{ height: "100%", width: "100%" }} />;
}

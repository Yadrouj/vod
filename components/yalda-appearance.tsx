"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { siteSeason, nextSeasonTransition, seasonClock } from "@/lib/site-season";

export function YaldaAppearance({ mode, serverTime }: { mode: string; serverTime: number }) {
  const pathname = usePathname();
  const clock = useRef<ReturnType<typeof seasonClock> | null>(null);
  useEffect(() => {
    // The root layout persists on navigation. Keep the same time anchor.
    if (clock.current?.serverTime !== serverTime) clock.current = seasonClock(serverTime);
    const current = clock.current;
    let timer: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(timer);
      const now = current.now();
      const excluded = /^\/(?:admin|kids|tv)(?:\/|$)/.test(pathname);
      const season = siteSeason(now, mode);
      if (!excluded && season) document.documentElement.dataset.season = season;
      else delete document.documentElement.dataset.season;
      const transition = nextSeasonTransition(now, mode);
      if (transition !== null) timer = setTimeout(sync, Math.min(transition - now, 2_147_483_647));
    };
    sync();
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [mode, pathname, serverTime]);
  return null;
}

"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { siteSeason, nextSeasonTransition } from "@/lib/site-season";

export function YaldaAppearance({ mode }: { mode: string }) {
  const pathname = usePathname();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(timer);
      const now = Date.now();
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
  }, [mode, pathname]);
  return null;
}

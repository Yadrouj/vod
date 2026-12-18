"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { isYaldaSeason, nextYaldaTransition } from "@/lib/yalda";

export function YaldaAppearance({ mode }: { mode: string }) {
  const pathname = usePathname();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(timer);
      const now = Date.now();
      const excluded = /^\/(?:admin|kids|tv)(?:\/|$)/.test(pathname);
      if (!excluded && isYaldaSeason(now, mode)) document.documentElement.dataset.season = "yalda";
      else delete document.documentElement.dataset.season;
      const transition = nextYaldaTransition(now, mode);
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

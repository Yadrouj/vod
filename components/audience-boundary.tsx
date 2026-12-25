"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, type ReactNode } from "react";
import { MusicPlaybackProvider } from "./music-playback-provider";
import { TelegramMiniAppBridge } from "./telegram-mini-app-bridge";
import type { Locale } from "@/lib/i18n";
import { ProductAnalytics } from './product-analytics';

export function AudienceBoundary({ children, adultChrome, measurementId, locale }: { locale: Locale; children: ReactNode; adultChrome: ReactNode; measurementId: string }) {
  const pathname = usePathname();
  const kids = pathname === "/kids" || pathname.startsWith("/kids/");
  const tv = pathname === "/tv" || pathname.startsWith("/tv/");
  const admin=pathname === '/admin' || pathname.startsWith('/admin/');
  useLayoutEffect(() => {
    // Disable an already loaded GA instance as well as avoiding initial loading.
    Object.assign(window, { [`ga-disable-${measurementId}`]: kids || admin });
  }, [kids, admin, measurementId]);
  // TV owns its navigation/player; omit floating website chrome.
  if (kids || admin) return <>{children}</>;
  if(tv)return <><ProductAnalytics locale={locale} />{children}</>;
  return <MusicPlaybackProvider><ProductAnalytics locale={locale} /><TelegramMiniAppBridge />{children}{adultChrome}</MusicPlaybackProvider>;
}

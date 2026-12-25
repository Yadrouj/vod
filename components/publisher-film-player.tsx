"use client";

import { useState, useSyncExternalStore } from "react";
import { Play, ExternalLink } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import type { VodItem } from "@/lib/types";
import { validPublisherPlayer } from "@/lib/publisher-player";
import { mirroredImageUrl } from "@/lib/image-url";

const subscribeReady = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

type Props = {
  source: VodItem["publisherPlayer"];
  title: string;
  poster?: string | null;
  locale?: Locale;
};

export function PublisherFilmPlayer({ source, title, poster, locale = "fa" }: Props) {
  const [opened, setOpened] = useState<string | null>(null);
  const ready = useSyncExternalStore(subscribeReady, clientReady, serverReady);
  const player = validPublisherPlayer(source);
  if (!player) return null;

  const fa = locale === "fa";
  const name = player.provider === "aparat" ? (fa ? "آپارات" : "Aparat") : player.provider === "archive" ? "Internet Archive" : "NFB";
  const play = fa ? `پخش ${title} از ${name}` : `Play ${title} on ${name}`;

  return <section className="youtube-player-card" dir={fa ? "rtl" : "ltr"} aria-label={play} data-publisher={player.provider}>
    <div className="youtube-player-heading">
      <div>
        <span className="youtube-player-kicker">{player.provider === "nfb" ? "National Film Board of Canada" : name}</span>
        <h2>{title}</h2>
        <p>{fa ? `دسترسی به این ویدیو و محدودیت‌های منطقه‌ای را ${name} تعیین می‌کند.`
          : `${name} controls video availability and regional access.`}</p>
      </div>
      <a href={player.sourceUrl} target="_blank" rel="noopener noreferrer" className="youtube-source-link">
        <ExternalLink size={16} /> {fa ? "صفحهٔ منبع" : `Open on ${name}`}
      </a>
    </div>
    <div className="youtube-player-stage">
      {opened === player.embedUrl ? (
        <iframe title={`${title} · ${name}`} src={player.embedUrl} allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <button type="button" className="youtube-player-poster" disabled={!ready} aria-busy={!ready} aria-label={play}
          style={poster ? { backgroundImage: `url(${JSON.stringify(mirroredImageUrl(poster))})` } : undefined}
          onClick={() => setOpened(player.embedUrl)}>
          <span className="youtube-play-control" aria-hidden="true"><Play fill="currentColor" size={30} /></span>
          <span className="youtube-poster-copy">{ready
            ? fa ? `باز کردن پلیر رسمی ${name}` : `Open ${name} player`
            : fa ? "در حال آماده‌سازی پلیر…" : "Preparing player…"}</span>
        </button>
      )}
    </div>
    <footer className="youtube-player-footer"><small>{fa
      ? "اگر پخش برای کشور شما موجود نبود، صفحهٔ منبع را بررسی کنید. لینک دانلود مستقیم یا پخش همزمان برای این منبع ارائه نمی‌شود."
      : "If playback is unavailable, try the source page. Direct downloads and watch parties are unavailable for this source."}</small></footer>
  </section>;
}

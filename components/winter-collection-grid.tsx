"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Clapperboard, Disc3, LoaderCircle, Music2, Play } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import type { MusicTrack } from "@/lib/music-types";
import { useMusicPlayback } from "./music-playback-provider";
import styles from "./winter-collections.module.css";

type Card = { id: string; title: string; caption: string; count: number; image: string | null };

export function WinterCollectionGrid({ cards, locale }: { cards: Card[]; locale: Locale }) {
  const fa = locale === "fa";
  const { play } = useMusicPlayback();
  const active = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState("");
  const [failed, setFailed] = useState("");
  useEffect(() => () => active.current?.abort(), []);

  async function start(id: string) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(id);
    setFailed("");
    try {
      const response = await fetch("/api/music/collections/" + encodeURIComponent(id), { signal: controller.signal });
      if (!response.ok) throw new Error("Playlist unavailable");
      const { tracks }: { tracks: MusicTrack[] } = await response.json();
      if (controller.signal.aborted) return;
      if (!tracks?.[0]) throw new Error("Playlist empty");
      play({ track: tracks[0], queue: tracks.slice(1), albumMode: true });
    } catch {
      if (!controller.signal.aborted) setFailed(id);
    } finally {
      if (!controller.signal.aborted) setLoading("");
    }
  }

  return <div className={styles.grid}>
    {cards.map(card => {
      const video = card.id === "music-video-premieres";
      const Icon = video ? Clapperboard : Music2;
      const pending = card.id === loading;
      const failedToStart = card.id === failed;
      const count = card.count.toLocaleString(locale === "hi" ? "hi-IN" : fa ? "fa-IR" : "en");
      const unit = video ? (fa ? "ویدیو" : locale === "hi" ? "वीडियो" : "videos") : (fa ? "آهنگ" : locale === "hi" ? "गाने" : "tracks");
      return <article className={styles.card} key={card.id} data-collection={card.id}>
        <div className={styles.art}>
          <Disc3 className={styles.record} size={56} aria-hidden />
          {card.image && <Image alt="" src={card.image} fill unoptimized loading="lazy" decoding="async" />}
          <span className={styles.count}><Icon size={14} aria-hidden />{count} {unit}</span>
        </div>
        <h3><Link href={"/music/collections/" + encodeURIComponent(card.id)} prefetch={false}>{card.title}</Link></h3>
        <button className={styles.start} type="button" aria-busy={pending} disabled={pending}
          aria-label={locale === "hi" ? card.title + (pending ? " लोड हो रही है" : " चलाएँ") : (pending ? (fa ? "در حال آماده‌سازی " : "Loading ") : (fa ? "پخش " : "Play ")) + card.title}
          onClick={() => start(card.id)}>
          {pending ? <LoaderCircle size={21} aria-hidden /> : <Play size={19} fill="currentColor" aria-hidden />}
        </button>
        {failedToStart
          ? <p className={styles.error} role="status">{fa ? "پخش شروع نشد. روی نام پلی‌لیست بزنید." : locale === "hi" ? "प्लेबैक शुरू नहीं हुआ। नाम पर टैप करके प्लेलिस्ट खोलें।" : "Couldn’t start. Open the playlist by title."}</p>
          : <p>{card.caption}</p>}
      </article>;
    })}
  </div>;
}

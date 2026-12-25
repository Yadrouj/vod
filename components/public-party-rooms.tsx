"use client";

import Link from "next/link";
import { DoorOpen, Headphones, Play, Radio, Signal, UsersRound, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { WatchTogetherLauncher } from "@/components/watch-together-launcher";
import type { Locale } from "@/lib/i18n";
import type { PartyPublicRoom } from "@/lib/watch-party-types";
import { mirroredImageUrl } from "@/lib/image-url";

type Mode = "listen" | "watch";

export function PublicPartyRooms({ mode, locale, limit = 6 }: { mode: Mode; locale: Locale; limit?: number }) {
  const [rooms, setRooms] = useState<PartyPublicRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const listening = mode === "listen";
  const fa = locale === "fa";
  const title = listening ? (fa ? "اتاق‌های شنیدنِ زنده" : locale === "hi" ? "लाइव संगीत रूम" : "Live listening rooms") : (fa ? "اتاق‌های تماشای زنده" : locale === "hi" ? "लाइव वॉच रूम" : "Live watch rooms");
  const subtitle = listening ? (fa ? "ببین مردم همین الآن چه چیزی را باهم گوش می‌دهند." : locale === "hi" ? "दूसरों के साथ एक ही गाना सुनें।" : "Join people listening to the same beat right now.") : (fa ? "یک فیلم را تنها نبین؛ به جمعی که همین الآن در حال تماشا هستند برس." : locale === "hi" ? "लाइव रूम में शामिल हों और साथ देखें।" : "Do not watch alone — join a room already in progress.");

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    let pending = false;
    const load = async () => {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const response = await fetch(`/api/watch-party/public-rooms?mode=${mode}&limit=${Math.max(1, Math.min(limit, 12))}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Rooms unavailable");
        const data = await response.json() as { rooms?: PartyPublicRoom[] };
        if (alive) setRooms((data.rooms ?? []).filter(room => room.participantCount > 0).sort((a, b) => Number(a.paused) - Number(b.paused) || b.participantCount - a.participantCount));
      } catch (error) {
        if ((error as { name?: string })?.name !== "AbortError" && alive) setRooms([]);
      } finally {
        pending = false;
        if (alive) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 10_000);
    return () => {
      alive = false;
      controller.abort();
      window.clearInterval(timer);
    };
  }, [limit, mode]);

  return <section className={`public-party-rooms public-party-rooms-${mode}`} data-media-theme={listening ? "music" : "cinema"} dir={fa ? "rtl" : "ltr"} aria-labelledby={`public-${mode}-rooms-heading`}>
    <header className="public-party-rooms-head">
      <div><p><Radio size={14} /> {listening ? "LISTEN TOGETHER" : "WATCH TOGETHER"}</p><h2 id={`public-${mode}-rooms-heading`}>{title}</h2><span>{subtitle}</span></div>
      <WatchTogetherLauncher locale={locale} placement="inline" experience={listening ? "listen" : "watch"} label={listening ? (fa ? "ساخت اتاق شنیدن" : locale === "hi" ? "संगीत रूम बनाएँ" : "Start listening room") : (fa ? "ساخت اتاق تماشا" : locale === "hi" ? "वॉच रूम बनाएँ" : "Start watch room")} />
    </header>
    {loading ? <div className="public-party-rooms-loading">{fa ? "اتاق‌های زنده را چک می‌کنیم…" : locale === "hi" ? "लाइव रूम ढूँढ रहे हैं…" : "Checking live rooms…"}</div> : rooms.length ? <div className="public-party-rooms-grid">
      {rooms.map((room) => <Link href={`/watch-together/${room.roomId}`} className="public-party-room-card" key={room.roomId}>
        <span className="public-party-room-art" style={room.posterUrl ? { backgroundImage: `url("${mirroredImageUrl(room.posterUrl)}")` } : undefined}>{listening ? <Headphones size={22} /> : <Play size={22} fill="currentColor" />}</span>
        <div className="public-party-room-copy"><strong>{room.title}</strong><small>{room.sharedAudio ? (fa ? `${room.sharedAudio.name} فایل شخصی پخش می‌کند` : `${room.sharedAudio.name} is streaming local audio`) : room.artistName || (room.paused ? (fa ? "آمادهٔ شروع" : locale === "hi" ? "शुरू करने के लिए तैयार" : "Ready to start") : (fa ? "در حال پخش" : locale === "hi" ? "अभी चल रहा है" : "Playing now"))}</small></div>
        <span className="public-party-room-presence"><UsersRound size={14} /> {room.participantCount.toLocaleString(fa ? "fa-IR" : locale === "hi" ? "hi-IN" : "en-US")}</span>
        <span className="public-party-room-join">{listening ? <Volume2 size={15} /> : <DoorOpen size={15} />} {fa ? "پیوستن" : locale === "hi" ? "शामिल हों" : "Join"}</span>
      </Link>)}
    </div> : <div className="public-party-rooms-empty"><Signal size={19} /><span>{listening ? (fa ? "هنوز اتاق شنیدن عمومی فعالی نیست؛ تو اولین نفر باش." : locale === "hi" ? "अभी कोई सार्वजनिक संगीत रूम लाइव नहीं है। पहला रूम बनाएँ।" : "No public listening room is live yet — start the first one.") : (fa ? "هنوز اتاق تماشای عمومی فعالی نیست؛ یک اتاق بساز و جمع را راه بینداز." : locale === "hi" ? "अभी कोई सार्वजनिक वॉच रूम लाइव नहीं है। रूम बनाएँ और दोस्तों को बुलाएँ।" : "No public watch room is live yet — start one and bring people in.")}</span></div>}
  </section>;
}

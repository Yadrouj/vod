"use client";

import { AudioLines, ChevronDown, Disc3, Info, Pause, Play, Search, Shuffle, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { artistLibrary, artistQueue, artistTrackMatches, artistTrackTitle } from "@/lib/artist-queue";
import { mirroredImageUrl } from "@/lib/image-url";
import type { MusicTrack } from "@/lib/music-types";
import { MusicPlayer } from "./music-player";
import { useMusicPlayback } from "./music-playback-provider";
import { YaldaOrnament } from "./yalda-ornament";
import styles from "./artist-library.module.css";

type Props = {
  artistName: string;
  tracks: MusicTrack[];
  identity: ReactNode;
  filters: ReactNode;
  offset: number;
};

// Media events also cover keyboard, headset and system controls. Ignore the
// hidden incoming AutoMix deck and any video playing elsewhere on the page.
function playingId() {
  const media = document.querySelector<HTMLMediaElement>("#persistent-music-player [data-analytics-media]");
  return media && !media.paused && !media.ended ? media.dataset.analyticsId : undefined;
}

function subscribe(listener: () => void) {
  const events = ["play", "pause", "ended", "emptied"];
  for (const event of events) document.addEventListener(event, listener, true);
  return () => { for (const event of events) document.removeEventListener(event, listener, true); };
}

export function ArtistLibrary({ artistName, tracks, identity, filters, offset }: Props) {
  const { play } = useMusicPlayback();
  const library = useMemo(() => artistLibrary(tracks), [tracks]);
  const [kind, setKind] = useState<"audio" | "video">(library.audio.length ? "audio" : "video");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<MusicTrack>();
  const matches = useMemo(() => artistTrackMatches(library[kind], query), [library, kind, query]);
  const current = useSyncExternalStore(subscribe, playingId, () => undefined);
  const active = matches.find(track => current === "music:" + track.id && (!selected || selected.kind === track.kind));
  const first = selected ?? library[kind][0];
  const queue = useMemo(() => first ? artistQueue(library[first.kind === "video" ? "video" : "audio"], first).slice(1) : [], [first, library]);

  function choose(start?: MusicTrack, shuffle = false) {
    if (!shuffle && active && (!start || active.id === start.id)) {
      // Let the engine record pause intent and stop both decks during a mix.
      document.querySelector<HTMLButtonElement>("#persistent-music-player .music-play-toggle")?.click();
      return;
    }
    const [track, ...rest] = artistQueue(matches, start, shuffle);
    if (!track) return;
    setSelected(track);
    play({ track, queue: rest, albumMode: true, onTrackPlay: setSelected });
    if (track.kind === "video") document.getElementById("artist-player")?.scrollIntoView({ block: "nearest" });
  }

  function switchKind(next: "audio" | "video") {
    setKind(next);
    setQuery("");
  }

  return <>
    <header className={styles.hero} data-artist-hero>
      {identity}
      {first && <div className={styles.actions}>
        <button type="button" className={styles.primary} data-artist-play disabled={!matches.length}
          onClick={() => choose(matches.find(track => track.id === selected?.id))}>
          {active ? <Pause fill="currentColor" size={21} /> : <Play fill="currentColor" size={21} />}
          {active ? "مکث" : "پخش"}
        </button>
        <button type="button" className={styles.shuffle} data-artist-shuffle onClick={() => choose(undefined, true)} disabled={matches.length < 2}>
          <Shuffle size={19} /> پخش درهم
        </button>
        <a href="#artist-tracks" className={styles.skip}><ChevronDown size={17} /> فهرست آثار</a>
      </div>}
    </header>
    {filters}
    {!tracks.length ? <section id="artist-tracks" className={styles.empty}>
      <h2>هنوز اثری در آرشیو سرونما نداریم</h2><p>معرفی و کاور آثار را در پایین ببینید.</p>
    </section> : <div className={styles.workspace}>
      <section id="artist-tracks" className={styles.tracks} aria-label={"آرشیو " + artistName}>
        {first && <>
          <div className={styles.tools}>
            {library.audio.length && library.video.length ? <div className={styles.kinds} role="group" aria-label="نوع آثار">
              <button type="button" aria-pressed={kind === "audio"} onClick={() => switchKind("audio")}>آهنگ‌ها</button>
              <button type="button" aria-pressed={kind === "video"} onClick={() => switchKind("video")}>موزیک‌ویدیوها</button>
            </div> : <h2>{kind === "audio" ? "آهنگ‌ها" : "موزیک‌ویدیوها"}</h2>}
            <a href="#artist-player" className={styles.jump}><AudioLines size={17} /> پخش‌کننده</a>
            <div className={styles.search}>
              <Search size={17} />
              <input value={query} onChange={event => setQuery(event.target.value)} aria-label="جستجو در قطعه‌ها" placeholder="جستجو در این صفحه" />
              {query && <button type="button" onClick={() => setQuery("")} aria-label="پاک کردن جستجو"><X size={16} /></button>}
            </div>
          </div>
          <ol className={styles.list}>
            {matches.map((track, index) => {
              const title = artistTrackTitle(track);
              const playing = track === active;
              return <li key={track.id} data-playing={playing} data-artist-track={track.id}>
                <button type="button" className={styles.track} onClick={() => choose(track)} aria-current={playing || undefined}
                  aria-label={(playing ? "مکث " : "پخش ") + title}>
                  <span className={styles.number}>{(offset + index + 1).toLocaleString("fa-IR")}</span>
                  <span className={styles.cover} data-yalda-thumb>
                    {track.coverUrl ? <Image unoptimized src={mirroredImageUrl(track.coverUrl)} alt="" loading="lazy" width={48} height={48} /> : <Disc3 size={20} />}
                    <YaldaOrnament id={track.id} />
                  </span>
                  <span className={styles.copy}>
                    <strong dir="auto">{title}</strong>
                    <small dir="auto">{track.artists.map(artist => artist.name).join(" · ") || artistName}</small>
                  </span>
                  <span className={styles.toggle}>{playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</span>
                </button>
                <Link href={"/music/" + track.id} prefetch={false} className={styles.info} aria-label={"صفحه و دانلود " + title}><Info size={18} /></Link>
              </li>;
            })}
          </ol>
          {!matches.length && <p className={styles.empty} role="status">قطعه‌ای پیدا نشد. نام کوتاه‌تری امتحان کن.</p>}
        </>}
        {library.unavailable.length > 0 && <details className={styles.unavailable}>
          <summary>{library.unavailable.length.toLocaleString("fa-IR")} قطعه فعلاً پخش آنلاین ندارد</summary>
          <ul>{library.unavailable.map(track => <li key={track.id}><Link href={"/music/" + track.id} prefetch={false}>{artistTrackTitle(track)}</Link></li>)}</ul>
        </details>}
      </section>
      {first && <aside className={styles.player} id="artist-player" aria-label="پخش‌کننده">
        <MusicPlayer track={first} queue={queue} albumMode onTrackPlay={setSelected} />
        <a href="#artist-tracks" className={styles.jump}>بازگشت به فهرست آثار</a>
      </aside>}
    </div>}
  </>;
}

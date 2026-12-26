import Link from "next/link";
import { Info, Music2 } from "lucide-react";
import type { MusicTrack } from "@/lib/music-types";
import { mirroredImageUrl } from "@/lib/image-url";
import { YaldaOrnament } from "./yalda-ornament";
import { hasMusicPlayback } from "@/lib/music-availability";
import { MusicCardPlay } from "./music-card-play";

export function MusicCard({ track, priority = false }: { track: MusicTrack; priority?: boolean }) {
  const playable = hasMusicPlayback(track);
  const year = Number(track.publishedAt?.match(/\b(19|20)\d{2}\b/)?.[0] ?? 0);
  const isFresh = year >= new Date().getUTCFullYear();
  const folderDate = [track.folder.year, track.folder.month, track.folder.day].filter(Boolean).join("-");
  const releasedAt = Date.parse(track.publishedAt || folderDate);
  const today = Date.parse(new Date().toISOString().slice(0, 10));
  const releasedThisWeek = Number.isFinite(releasedAt) && today - releasedAt >= 0 && today - releasedAt <= 7 * 24 * 60 * 60 * 1_000;
  const arrivalAge = track.addedAt ? today - Date.parse(track.addedAt.slice(0, 10)) : NaN;
  const recentlyAdded = Number.isFinite(arrivalAge) && arrivalAge >= 0 && arrivalAge <= 7 * 86400_000;
  const freshLabel = recentlyAdded ? "تازه در آرشیو" : releasedThisWeek ? "تازه این هفته" : isFresh ? `NEW ${year}` : null;
  return (
    <div className="music-card-frame">
    <Link prefetch={false} href={`/music/${track.id}`} className={`music-card${freshLabel ? " music-card-is-fresh" : ""}`} dir="auto">
      <div className="music-card-cover">
        <span className="music-card-fallback" aria-hidden="true"><Music2 /><b>{(track.persianTitle || track.title).slice(0, 1)}</b></span>
        {track.coverUrl ? <img src={mirroredImageUrl(track.coverUrl)} alt="" loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" referrerPolicy="no-referrer" /> : null}
        {!playable && <i><Info size={15}/></i>}
        <em>{track.kind === "video" ? "Video" : "Track"}</em>
        {!playable ? <span className="music-card-fresh">{track.sourcePages?.length ? "منابع اثر" : "بدون پخش"}</span> : freshLabel && <span className="music-card-fresh">{freshLabel}</span>}
        <YaldaOrnament id={track.id} />
      </div>
      <div className="music-card-copy">
        <strong>{track.title}</strong>
        <span>{track.artists.map((artist) => artist.name).join(" • ")}</span>
        {track.album?.title && <small>{track.album.title}</small>}
        {!!track.sourcePages?.length && <small>{track.sourcePages.map(source => source.name).join(" · ")}</small>}
      </div>
    </Link>
    {playable && <MusicCardPlay id={track.id} title={track.persianTitle||track.title}/>}
    </div>
  );
}

import { decodedParams } from "@/lib/route-params";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MusicArtistPlaylist } from "@/components/music-artist-playlist";
import { loadMoodPlaylists, resolveMoodPlaylistTracks } from "@/lib/mood-playlists";
import { mirroredImageUrl } from "@/lib/image-url";
import { Music2 } from "lucide-react";
import { titleMetadata } from "@/lib/seo";
import styles from "@/components/music-refresh.module.css";
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> };
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: Props) {
  const { id } = await decodedParams(params);
  const playlist = (await loadMoodPlaylists()).playlists.find(p => p.id === id);
  return titleMetadata({ title: playlist?.title || "پلی‌لیست موسیقی", description: playlist?.description || "گلچین موسیقی سرونما", pathname: `/music/collections/${id}` });
}
export default async function CollectionPage({ params, searchParams }: Props) {
  const { id } = await decodedParams(params);
  const playlist = (await loadMoodPlaylists()).playlists.find(p => p.id === id);
  if (!playlist) notFound();
  const ids = [...new Set(playlist.trackIds)];
  const query = await searchParams;
  const pageCount = Math.max(1, Math.ceil(ids.length / 80));
  const requestedPage = Number(query.page);
  const page = Number.isFinite(requestedPage) ? Math.min(pageCount, Math.max(1, Math.floor(requestedPage) || 1)) : 1;
  const pageHref = (value: number) => `/music/collections/${encodeURIComponent(id)}?page=${value}`;
  const tracks = await resolveMoodPlaylistTracks(playlist, ids.slice((page - 1) * 80, page * 80));
  const art = mirroredImageUrl(playlist.covers[0]);
  return <main className={`shell ${styles.page}`} dir="rtl"><div className="wrap"><Link href="/music/collections">← همهٔ مجموعه‌ها</Link>
    <header className="collection-intro">
      {art ? <img src={art} alt="" decoding="async" /> : <span className="collection-placeholder"><Music2 aria-hidden="true" /></span>}
      <div><small>{playlist.mood} · {ids.length.toLocaleString("fa-IR")} قطعه · {playlist.artistCount.toLocaleString("fa-IR")} هنرمند</small><h1>{playlist.title}</h1><p>{playlist.description}</p>
        {playlist.inspiration && <p>انتخاب سرونما · الهام از <a href={playlist.inspiration.url} target="_blank" rel="noreferrer">{playlist.inspiration.name} ↗</a></p>}</div>
    </header>
    {(playlist.publisher || playlist.artistSlug) && <nav className={styles.tools} aria-label="خواننده و ناشر مجموعه">
      {playlist.artistSlug && <Link href={`/music/artists/${encodeURIComponent(playlist.artistSlug)}`}>همهٔ آثار این خواننده</Link>}
      {(playlist.publishers ?? (playlist.publisher ? [playlist.publisher] : [])).map(publisher => <a key={publisher.url} href={publisher.url} target="_blank" rel="noreferrer">لینک ناشر: {publisher.name} ↗</a>)}
    </nav>}
    <MusicArtistPlaylist artistName={playlist.title} tracks={tracks} />{pageCount > 1 && <nav className={styles.tools} aria-label="صفحه‌بندی پلی‌لیست">
    {page > 1 && <Link href={pageHref(page - 1)}>← قبلی</Link>}
    <span>صفحهٔ {page.toLocaleString("fa-IR")} از {pageCount.toLocaleString("fa-IR")}</span>
    {page < pageCount && <Link href={pageHref(page + 1)}>بعدی →</Link>}
  </nav>}<p>لینک هر آهنگ و نام منبع در صفحهٔ همان اثر موجود است.</p></div></main>;
}

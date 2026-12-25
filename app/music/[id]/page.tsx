import { decodedParams } from "@/lib/route-params";
import {RelatedEditions} from '@/components/listening-room';
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ExternalLink, Download } from "lucide-react";
import { MusicPlayer } from "@/components/music-player";
import { StructuredData } from "@/components/structured-data";
import { findMusicTrack, loadMusicIndex, relatedMusic } from "@/lib/music";
import { musicJsonLd, musicMetadata } from "@/lib/seo";
import { notFound } from "next/navigation";
import styles from "./music-detail.module.css";
import { EntityFaqSection } from '@/components/entity-faq';
import { musicFaqs } from '@/lib/entity-seo';
import { mirroredImageUrl } from "@/lib/image-url";
import {downloadGateUrl} from '@/lib/download-gate';
import {hasMusicPlayback, musicRecoveryLinks} from '@/lib/music-availability';
import { indianCatalogArtwork } from '@/lib/indian-catalog';
import { getLocale } from '@/lib/server-locale';

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [{ id }, index] = await Promise.all([decodedParams(params), loadMusicIndex()]);
  const track = findMusicTrack(index, id);
  return track ? musicMetadata(track) : { title: "Music track not found" };
}

export default async function MusicDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?:Promise<Record<string,string|string[]|undefined>> }) {
  const [{ id }, index, locale] = await Promise.all([decodedParams(params), loadMusicIndex(), getLocale()]);
  const track = findMusicTrack(index, id);
  if (!track) notFound();

  const more = relatedMusic(index, track, 24).filter(hasMusicPlayback).slice(0, 12);
  const sharedPlay=(await searchParams)?.play==='1';
  const download=track.sources.find(s=>s.kind==='download'&&s.available!==false)||track.sources.find(s=>s.available!==false);
  const recovery = hasMusicPlayback(track) ? null : musicRecoveryLinks(track);
  const artwork = indianCatalogArtwork(track.id);
  const references = track.sourcePages ?? [];
  const copy = locale === "hi"
    ? { unavailable: "इस गाने की फ़ाइल अभी SarvNema पर सुनने और डाउनलोड करने के लिए उपलब्ध नहीं है।", request: "गाने का अनुरोध करें", credits: "स्रोत", cover: "कवर" }
    : locale === "en"
      ? { unavailable: "This track's audio file is currently unavailable for playback and download in SarvNema.", request: "Request this song", credits: "Sources", cover: "Cover artwork" }
      : { unavailable: "فایل این قطعه فعلاً در سرونما برای پخش و دانلود در دسترس نیست.", request: "درخواست آهنگ", credits: "منابع اثر", cover: "کاور اثر" };

  return (
    <main className={`shell ${styles.page}`} dir="rtl">
      <StructuredData data={musicJsonLd(track)} />
      <div className="wrap">
        <nav className={styles.topbar} data-seasonal-header aria-label="مسیر موسیقی"><Link href="/music" className="music-back"><ArrowLeft size={16} /> بازگشت به موسیقی</Link><Link href="/music/playlists">پلی‌لیست‌های من</Link></nav>
        <h1 className={styles.screenReaderTitle}>{track.persianTitle || track.title}</h1>
        <section id="downloads" className={styles.workspace} aria-label="آهنگ و کنترل‌های پخش">
          {recovery ? <div className={styles.recovery} data-music-recovery>
            {track.coverUrl && <Image src={mirroredImageUrl(track.coverUrl)} width={146} height={146} alt="" unoptimized loading="eager" fetchPriority="high" />}
            <div>
              <strong dir="auto">{references.length && locale !== "fa" ? track.title : recovery.title}</strong>
              <Link href={"/music/artists/" + encodeURIComponent(track.artist.slug)}>{recovery.artist}</Link>
              <p dir={locale === "fa" ? "rtl" : "ltr"}>{copy.unavailable}</p>
              <div className={styles.options}>
                {references.length ? references.map(source => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" data-music-source-page>{source.name} <ExternalLink size={16}/></a>) : <a href={recovery.listen} target="_blank" rel="noopener noreferrer">
                  {recovery.exact ? "مشاهده در Apple Music" : "جستجو در Apple Music"} <ExternalLink size={16}/>
                </a>}
                <Link prefetch={false} href={recovery.request}>{copy.request}</Link>
              </div>
            </div>
          </div> : <MusicPlayer track={track} queue={more} playRequest={sharedPlay?1:undefined} />}
        </section>
        {!!references.length && !recovery && <section className={styles.sourceCredits} aria-label={copy.credits}>
          <strong>{copy.credits}</strong>
          {references.map(source => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" data-music-source-page>{source.name} <ExternalLink size={14}/></a>)}
        </section>}
        {artwork && <p className={styles.artCredit}><a href={artwork.sourceUrl} target="_blank" rel="noopener noreferrer">{copy.cover} · {artwork.credit} {artwork.album && " · " + artwork.album} <ExternalLink size={13}/></a></p>}
        {sharedPlay&&download&&<a className={styles.shareDownload} href={downloadGateUrl({url:download.url,musicId:track.id,title:track.persianTitle||track.title,quality:download.quality||download.label})} target="_blank" rel="noopener noreferrer"><Download size={18}/> دانلود این آهنگ</a>}
        <RelatedEditions track={track.id}/>
        {(!recovery || track.description) && <details className={styles.about}><summary>دربارهٔ این اثر <span>{track.category}</span></summary><p>{track.description}</p>{!recovery && <a href={track.sourceUrl} target="_blank" rel="noreferrer">منبع اثر <ExternalLink size={14} /></a>}</details>}

        {more.length > 0 && (
          <section className={styles.related}>
            <header className="music-queue-title"><small>بعد از این قطعه</small><h2>صف پیشنهادی</h2></header>
            <div className={styles.tracks}>
              {more.map((item,i) => (
                <Link key={item.id} href={`/music/${item.id}`}>
                  <b className="music-queue-number" aria-hidden="true">{(i+1).toLocaleString('fa-IR')}</b>
                  {item.coverUrl && <img src={mirroredImageUrl(item.coverUrl)} loading="lazy" decoding="async" alt="" />}
                  <span><strong>{item.persianTitle || item.title}</strong><small>{item.artists.map(artist => artist.name).join(" · ")}</small></span>
                </Link>
              ))}
            </div>
          </section>
        )}
        {!recovery && <EntityFaqSection items={musicFaqs(track)} />}
      </div>
    </main>
  );
}

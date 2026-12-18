import type { MoodPlaylist } from "./mood-playlists";
import type { MusicTrack } from "./music-types";
import snapshot from "./data/yalda-tracks.json";

export const yaldaTracks = snapshot as MusicTrack[];
export const yaldaPlaylist: MoodPlaylist = {
  id: "yalda-night",
  title: "شب یلدا | از شب چله تا ریمیکس",
  scope: "ایرانی",
  mood: "شب یلدا",
  description: "از شب یلدای ویگن تا ترانه‌های شب چله، آهنگ‌های دورهمی و ریمیکس‌های مخصوص بلندترین شب سال.",
  trackIds: yaldaTracks.map(track => track.id),
  covers: ["/brand/yalda-playlist.svg"],
  artistCount: new Set(yaldaTracks.flatMap(track => track.artists.map(artist => artist.slug))).size,
  updatedAt: "2026-12-19T00:00:00+03:30",
  selection: "yalda",
};

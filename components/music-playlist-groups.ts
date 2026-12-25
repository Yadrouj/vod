import type { MoodPlaylist } from "@/lib/mood-playlists";

type PlaylistGroupKey = Pick<MoodPlaylist, "id" | "selection" | "scope" | "mood">;

/** The catalogue filters never need recordings or source metadata. */
export function playlistSummary({ id, title, scope, mood, selection, artistCount, covers, trackIds }: MoodPlaylist) {
  return { id, title, scope, mood, selection, artistCount, covers: covers.slice(0, 4), trackCount: trackIds.length };
}

export const playlistKinds = {
  winter: "منتخب سرونما",
  room: "اتاق شنیدن",
  regional: "آواهای محلی و انتخاب‌های ویژه",
  moods: "گلچین‌های حال‌وهوا",
  styles: "سبک‌ها",
  years: "سال انتشار",
  tags: "تگ‌های واقعی آرشیو",
  sources: "مجموعه‌های دیگر",
};

export function musicPlaylistKind(playlist: PlaylistGroupKey): keyof typeof playlistKinds {
  if (playlist.selection === "winter-2026") return "winter";
  if (playlist.selection === "listening-room") return "room";
  if (playlist.selection === "regional-publisher") return "regional";
  if (playlist.selection === "curated-mood" || playlist.selection === "editorial-tags") return "moods";
  if (playlist.selection === "genre-tags") return "styles";
  if (playlist.selection === "published-year") return "years";
  if (playlist.selection === "library-tags") return "tags";
  return "sources";
}

export function musicPlaylistGroups<T extends PlaylistGroupKey>(playlists: T[]) {
  const moods = playlists.filter(playlist => playlist.selection === "curated-mood");
  return [
    {
      id: "regional",
      title: "آواهای محلی و کشف‌های تازه",
      description: "لری، مازندرانی، کرمانجی و بختیاری؛ به‌علاوهٔ مجموعهٔ مستقل و برچسب‌دار هوش مصنوعی، همراه لینک ناشر.",
      playlists: playlists.filter(playlist => playlist.selection === "regional-publisher").slice(0, 5),
    },
    {
      id: "moods",
      title: "ایرانی؛ از جاده تا حال دل",
      description: "جاده شمال، رفاقت، دوستی و آواهای محلی؛ انتخاب حال‌وهوای امروزت با آهنگ‌های واقعی آرشیو.",
      playlists: (moods.length ? moods : playlists.filter(playlist => playlist.scope === "persian" && playlist.selection === "editorial-tags")).slice(0, 20),
    },
    {
      id: "styles",
      title: "پلی‌لیست‌های سبک و سلیقه",
      description: "از پاپ و ریمیکس ایرانی تا راک و جاز؛ انتخاب از برچسب‌های واقعی سبک.",
      playlists: playlists.filter(playlist => playlist.selection === "genre-tags").slice(0, 8),
    },
    {
      id: "years",
      title: "سفر در سال‌های انتشار",
      description: "بر اساس تاریخ ثبت‌شدهٔ آهنگ یا آلبوم؛ نه تاریخ اضافه‌شدن به آرشیو یا سال حدسی.",
      playlists: playlists.filter(playlist => playlist.selection === "published-year")
        .sort((left, right) => Number(right.mood) - Number(left.mood) || Number(right.id.includes("-persian-")) - Number(left.id.includes("-persian-"))).slice(0, 8),
    },
  ].filter(group => group.playlists.length > 0);
}

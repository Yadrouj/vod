const documentary = encodeURIComponent("مستند");
export const DOCUMENTARY_SOURCES = [
  { id: "hexdl", fa: "هکس دانلود", en: "HexDL", url: "https://hexdl.com/genre-movies/documentary-movie/" },
  { id: "filmekade", fa: "فیلم‌کده", en: "Filmekade", url: "https://filmekade.ir/genre-movies/" + documentary + "/" },
  { id: "topfilme", fa: "تاپ فیلم", en: "TopFilme", url: "https://topfilme.ir/genre-movies/" + documentary + "/" },
];

export function documentaryTitleUrl(value, base) {
  try {
    const url = new URL(value, base);
    if (url.origin !== new URL(base).origin || url.protocol !== "https:" || url.username || url.password) return null;
    // Only individual title detail pages, not category, sign-in, or media URLs.
    const slug = decodeURIComponent(url.pathname);
    if (!/^\/(?:movies?\/)?[\p{L}\p{N}_-]+\/?$/u.test(slug)
      || !/[-\d]/u.test(slug) || /(?:^|\/)(?:page|wp-admin|panel|login|auth|feed)(?:[-/]|$)/i.test(slug)) return null;
    url.search = ""; url.hash = "";
    return url.href;
  } catch { return null; }
}

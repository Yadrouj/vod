export const discoverKinds = ["all", "film", "series", "music"] as const;
export type DiscoverKind = typeof discoverKinds[number];
export function discoverKind(raw?: string): DiscoverKind {
  if (raw === "movie") return "film";
  return discoverKinds.find(kind => kind === raw) ?? "all";
}

export function searchActionHref(path: "/discover" | "/request", query = "", kind?: string) {
  const values = new URLSearchParams();
  const selected = discoverKind(kind);
  if (selected !== "all") values.set("kind", selected);
  if (query.trim()) values.set("q", query.trim().slice(0, 160));
  return values.size ? path + "?" + values.toString() : path;
}

export const discoveryPrompts = [
  { kind: "film", fa: "فیلم علمی تخیلی درباره سفر در زمان", en: "Sci-fi films about time travel" },
  { kind: "series", fa: "سریال معمایی کره‌ای", en: "Korean mystery series" },
  { kind: "music", fa: "آهنگ ایرانی برای جاده", en: "Persian music for a road trip" },
] as const;

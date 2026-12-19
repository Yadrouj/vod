export const YALDA_START = Date.parse("2026-12-18T00:00:00+03:30");
export const YALDA_END = Date.parse("2026-12-23T00:00:00+03:30");
export const YALDA_PLAYLIST_HREF = "/music/collections/yalda-night";

export function yaldaOrnament(id: string) {
  let hash = 2166136261;
  for (const letter of id) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
  return (["pomegranate", "persimmon", "nuts", "watermelon"] as const)[(hash >>> 16) % 4];
}

export function isYaldaSeason(now = Date.now(), mode = process.env.SARVNEMA_YALDA) {
  return mode === "always" || (mode !== "off" && now >= YALDA_START && now < YALDA_END);
}

export function nextYaldaTransition(now: number, mode: string) {
  if (mode === "always" || mode === "off") return null;
  return now < YALDA_START ? YALDA_START : now < YALDA_END ? YALDA_END : null;
}

export function instagramProfile(value = process.env.SARVNEMA_INSTAGRAM ?? "sarvnemair") {
  const match = /^(?:https:\/\/(?:www\.)?instagram\.com\/|@)?([a-z0-9_.]{1,30})\/?$/i.exec(value?.trim() || "");
  return match ? "https://www.instagram.com/" + match[1] + "/" : null;
}

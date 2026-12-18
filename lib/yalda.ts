const start = Date.parse("2026-12-18T00:00:00+03:30");
const end = Date.parse("2026-12-23T00:00:00+03:30");

export function isYaldaSeason(now = Date.now(), mode = process.env.SARVNEMA_YALDA) {
  return mode === "always" || (mode !== "off" && now >= start && now < end);
}

export function instagramProfile(value = process.env.SARVNEMA_INSTAGRAM ?? "sarvnemair") {
  const match = /^(?:https:\/\/(?:www\.)?instagram\.com\/|@)?([a-z0-9_.]{1,30})\/?$/i.exec(value?.trim() || "");
  return match ? "https://www.instagram.com/" + match[1] + "/" : null;
}

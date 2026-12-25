import { isYaldaSeason, nextYaldaTransition } from "./yalda";

// Ten calendar days in Tehran, including Christmas Day.
export const CHRISTMAS_START = Date.parse("2026-12-25T00:00:00+03:30");
export const CHRISTMAS_END = Date.parse("2027-01-04T00:00:00+03:30");

export function siteSeason(now = Date.now(), yaldaMode = "") {
  if (isYaldaSeason(now, yaldaMode)) return "yalda";
  if (now >= CHRISTMAS_START && now < CHRISTMAS_END) return "christmas";
  return undefined;
}

export function nextSeasonTransition(now: number, yaldaMode: string) {
  const next = [nextYaldaTransition(now, yaldaMode), CHRISTMAS_START, CHRISTMAS_END]
    .filter((time): time is number => time !== null && time > now);
  return next.length ? Math.min(...next) : null;
}

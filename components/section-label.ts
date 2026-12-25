import type { Locale } from "@/lib/i18n";

const hindiLabels: Record<string, string> = {
  "/films": "फ़िल्में",
  "/series": "सीरीज़",
  "/animation": "ऐनिमेशन",
  "/top-imdb": "IMDb टॉप",
  "/music": "संगीत",
  "/mag": "पत्रिका",
  "/iranian-films": "ईरानी फ़िल्में",
};

export function sectionLabel(item: { href: string; label: string; labelEn: string }, locale: Locale) {
  if (locale === "fa") return item.label;
  return locale === "hi" ? hindiLabels[item.href] ?? item.labelEn : item.labelEn;
}

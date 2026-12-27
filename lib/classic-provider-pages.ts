import providerPages from "./data/classic-provider-pages.json";
import type { Locale } from "./i18n";

// Publisher film pages have a separate access policy. These are never direct
// files, verified embeds or an indication that local playback is available.
const pages = new Map(Object.entries(providerPages));
export function classicProviderPage(id: string) {
  return pages.get(id);
}

export function classicProviderLabel(locale: Locale) {
  return "IMVBox · " + (locale === "fa" ? "ممکن است اشتراک لازم باشد"
    : locale === "hi" ? "सदस्यता ज़रूरी हो सकती है" : "Membership may be required");
}

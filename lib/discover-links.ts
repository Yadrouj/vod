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
  { kind: "film", fa: "یه پسر میره مدرسه جادوگری", en: "A boy goes to a school of magic", hi: "एक लड़का जादू के स्कूल जाता है",
    hint: { fa: "مثلاً مدرسه جادوگری", en: "Try a school of magic", hi: "जैसे जादू का स्कूल" } },
  { kind: "series", fa: "سریال کره‌ای با بازی‌های مرگبار", en: "A Korean series with deadly games", hi: "जानलेवा खेलों वाली कोरियाई सीरीज़",
    hint: { fa: "مثلاً بازی‌های مرگبار", en: "Try deadly games", hi: "जैसे जानलेवा खेल" } },
  { kind: "music", fa: "موسیقی بی‌کلام برای درس خوندن", en: "Instrumental music for studying", hi: "पढ़ाई के लिए बिना बोल का संगीत",
    hint: { fa: "مثلاً آهنگ برای مطالعه", en: "Try music for studying", hi: "जैसे पढ़ाई के लिए संगीत" } },
] as const;

// The live suggestion box still opens literal names in the regular search.
// Only route unmistakable description prompts on Enter to the finder.
export function isDescriptionPrompt(query: string) {
  const words = query.trim().slice(0, 160).toLowerCase().replace(/\u200c/g, " ").replace(/\s+/g, " ");
  return /(?:फ़िल्म|फिल्म|सीरीज़|सीरीज|संगीत|गाने).*(?:जिसमें|के बारे में|के लिए|वाली)|(?:की|का|वाली) (?:फ़िल्म|फिल्म|सीरीज़|सीरीज|संगीत)/u.test(words) ||
    /^(?:یه |یک |اون )?(?:فیلم|سریال|آهنگ|اهنگ|موزیک|موسیقی)(?:ی|ه)? .*(?:که |توش |درباره |برای |زیر )/.test(words) ||
    /\b(?:movie|series|show|film|song|music|track)s? (?:.* )?(?:where|about|for|under|without)\b/.test(words) ||
    (words.split(" ").length >= 5 && /\b(?:who|where|when|about|becomes|finds|travels|played|starring|set in|a man|a woman|a boy|a girl)\b|(?:داستان|بازیگر|صحنه|مردی|زنی|پسری|دختری|می رود|می شود|میره|میشه|که )|(?:जिसमें|कहानी|अभिनेता|लड़का|लड़की|आदमी|महिला)/u.test(words)) ||
    words.split(" ").length >= 9;
}

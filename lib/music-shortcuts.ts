export const MUSIC_RATES = [0.75, 1, 1.25, 1.5, 2];

type Key = Pick<KeyboardEvent, "key" | "code" | "shiftKey" | "altKey" | "ctrlKey" | "metaKey" | "defaultPrevented" | "isComposing" | "repeat">;
type Shortcut =
  | { type: "play" | "mute" | "previous" | "next" | "help" }
  | { type: "seek" | "percent" | "volume" | "rate"; value: number };

export function musicShortcut(event: Key): Shortcut | null {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return null;
  // Keep the same physical keys when users switch to a Persian layout.
  const key = /[\u0600-\u06ff]/.test(event.key) && /^(Key[A-Z]|Digit\d)$/.test(event.code)
    ? event.code.slice(-1).toLowerCase() : event.key.toLowerCase();
  if (key === "?" || key === "؟") return event.repeat ? null : { type: "help" };
  if (key === ">" || (event.shiftKey && event.code === "Period")) return { type: "rate", value: 1 };
  if (key === "<" || (event.shiftKey && event.code === "Comma")) return { type: "rate", value: -1 };
  if (event.shiftKey) {
    if (event.repeat) return null;
    if (key === "n") return { type: "next" };
    if (key === "p") return { type: "previous" };
    return null;
  }
  if (key === " " || key === "k") return event.repeat ? null : { type: "play" };
  if (key === "m") return event.repeat ? null : { type: "mute" };
  if (key === "arrowleft" || key === "arrowright") return { type: "seek", value: key === "arrowleft" ? -5 : 5 };
  if (key === "j" || key === "l") return { type: "seek", value: key === "j" ? -10 : 10 };
  if (key === "arrowup" || key === "arrowdown") return { type: "volume", value: key === "arrowup" ? 5 : -5 };
  if (/^\d$/.test(key)) return { type: "percent", value: Number(key) * 10 };
  return null;
}

export function musicKeyboardTarget(player: HTMLMediaElement, target: Element, key: string) {
  const host = player.closest<HTMLDialogElement>("[data-music-player-host]");
  const page = player.ownerDocument;
  if (!host?.open || host.hidden || !player.isConnected) return false;
  if (target !== page.body && target !== page.documentElement && !host.contains(target)) return false;
  if (target.closest("input, select, textarea, a, summary, [contenteditable]:not([contenteditable=false]), [role=textbox], [role=slider], [role=combobox], [role=button]")) return false;
  if (target.closest("button") && (key === " " || !target.closest(".music-player-transport"))) return false;
  return !page.querySelector('[data-player-frame], dialog[open]:not([data-music-player-host]), [aria-modal="true"]:not([data-music-player-host]), [role=dialog]:not(dialog, [data-music-player-host], [hidden], [aria-hidden=true])');
}

export function musicShortcutPosition(action: "seek" | "percent", value: number, current: number, duration: number) {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(current)) return null;
  const target = action === "seek" ? current + value : duration * value / 100;
  return Math.min(Math.max(0, duration - 0.1), Math.max(0, target));
}

export function adjacentMusicRate(current: number, direction: number) {
  return direction > 0
    ? MUSIC_RATES.find(rate => rate > current) ?? MUSIC_RATES[MUSIC_RATES.length - 1]
    : MUSIC_RATES.findLast(rate => rate < current) ?? MUSIC_RATES[0];
}

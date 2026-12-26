import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { openAsBlob } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { telegramFileLimit } from "../scripts/telegram-file-delivery.mjs";

export const partBytes = telegramFileLimit();
// Never trust a locally cached user profile or a chat ID supplied by the browser.
// The widget and Mini App use distinct signed data formats.
export function telegramRecipient(auth: unknown, token: string, now = Math.floor(Date.now() / 1000)) {
  if (!token || !auth) return;
  const mini = typeof auth === "string";
  if (!mini && (typeof auth !== "object" || Array.isArray(auth))) return;
  const fields = new Map<string, string>();
  const entries = mini ? new URLSearchParams(auth) : Object.entries(auth);
  for (const [key, val] of entries) {
    if (!/^[a-z_]+$/.test(key) || fields.has(key) || !["number","string"].includes(typeof val) || /[\r\n]/.test(String(val))) return;
    fields.set(key, String(val));
  }
  const hash = fields.get("hash"), date = Number(fields.get("auth_date"));
  if (!hash || !/^[0-9a-f]{64}$/.test(hash) || !Number.isSafeInteger(date) || date > now + 30 || date < now - 900) return;
  fields.delete("hash");
  const check = [...fields.keys()].sort().map(key => key + "=" + fields.get(key)).join("\n");
  const key = mini ? createHmac("sha256", "WebAppData").update(token).digest() : createHash("sha256").update(token).digest();
  if (!timingSafeEqual(createHmac("sha256", key).update(check).digest(), Buffer.from(hash, "hex"))) return;
  try {
    const id = mini ? JSON.parse(fields.get("user") || "{}").id : Number(fields.get("id"));
    if (Number.isSafeInteger(id) && id > 0) return id as number;
  } catch { return; }
}

function botEndpoint() {
  const token = process.env.BOT_API_TOKEN?.trim();
  if (!token) throw Error("unavailable");
  const base = (process.env.TELEGRAM_API_BASE_URL || "https://api.telegram.org").replace(/\/+$/, "");
  return base + "/bot" + token;
}

let profile: { username: Promise<string | null>; until: number } | undefined;
export async function botUsername() {
  if (profile && profile.until > Date.now()) return profile.username;
  const username = (async () => {
    try {
      const response = await fetch(botEndpoint() + "/getMe", {
        redirect: "error", cache: "no-store", signal: AbortSignal.timeout(9000),
      });
      const data = await response.json();
      const name = data?.result?.username;
      if (response.ok && data?.ok && typeof name === "string" && /^[A-Za-z0-9_]{5,32}$/.test(name)) return name;
    } catch { /* Never log bot URLs or errors containing tokens. */ }
    return null;
  })();
  profile = { username, until: Date.now() + 30000 };
  if (await username && profile.username === username) profile.until = Date.now() + 3600000;
  return username;
}

// Split at the actual Bot API limit. A Blob slice streams from the verified
// private file and never creates another on-disk copy.
export async function sendTorrentFile(chatId: number, filename: string, displayName: string,
  signal: AbortSignal, confirmed: (parts: number) => void, limit = partBytes, transport = fetch) {
  const blob = await openAsBlob(filename, { type: "application/octet-stream" });
  const count = Math.ceil(blob.size / limit);
  const title = Array.from(displayName.split("/").pop()!.replace(/[\\:*?"<>|]/g, "_")).slice(-100).join("");
  for (let n = 0; n < count; n++) {
    if (n) await delay(1100, undefined, { signal });
    signal.throwIfAborted();
    const form = new FormData();
    form.set("chat_id", String(chatId));
    form.set("caption", count === 1 ? title : title + " · " + (n + 1) + "/" + count + "\n7-Zip · " + title + ".001");
    const suffix = count > 1 ? "." + String(n + 1).padStart(3, "0") : "";
    form.set("document", blob.slice(n * limit, (n + 1) * limit), title + suffix);
    const result = await transport(botEndpoint() + "/sendDocument", {
      method: "POST", redirect: "error", cache: "no-store", body: form,
      signal: AbortSignal.any([signal, AbortSignal.timeout(12 * 60_000)]),
    }).then(res => res.json()).catch(() => null);
    // A connection loss can happen after Telegram already accepted a part.
    // Do not resend it automatically.
    if (result?.ok === false) throw Error("upload_failed");
    if (result?.ok !== true || !result.result?.message_id || result.result?.chat?.id !== chatId ||
        !result.result?.document?.file_id) throw Error("unknown");
    confirmed(n + 1);
  }
}

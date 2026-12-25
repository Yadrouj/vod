import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";

const text = (limit: number) => z.string().trim().max(limit)
  .refine(value => !/[\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(value.replace(/[\n\r\t]/g, "")));

// A location is a publisher, platform or region supplied by the visitor.
// Source URLs remain plain text in the inbox and are never fetched.
const submission = z.strictObject({
  kind: z.enum(["film", "series", "music"]),
  title: text(160).refine(value => /[\p{L}\p{N}\p{S}\p{P}]/u.test(value)),
  location: text(180).default(""),
  sourceUrl: text(600).default("").refine(value => {
    if (!value) return true;
    if (!/^https?:\/\/[^/\\\s]/i.test(value) || /[\\\s]/u.test(value)) return false;
    try {
      const url = new URL(value);
      return Boolean(url.hostname) && !url.username && !url.password;
    } catch { return false; }
  }),
  details: text(600).default(""),
  website: z.literal("").optional(),
});
export const statuses = ["new", "reviewed", "resolved"] as const;
export const statusChange = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{12}$/),
  status: z.enum(statuses),
});
type Submission = Omit<z.infer<typeof submission>, "website">;
type Change = z.infer<typeof statusChange>;
type Entry = Submission & Change & { createdAt: number };

export function parseMediaRequest(value: unknown): Submission | null {
  const parsed = submission.safeParse(value);
  if (!parsed.success) return null;
  const { kind, title, location, sourceUrl, details } = parsed.data;
  return { kind, title, location, sourceUrl, details };
}

function withInbox<T>(run: (db: DatabaseSync) => T) {
  const directory = path.resolve(process.env.MEDIA_REQUESTS_DIR || "data/media-requests");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(directory, "inbox.sqlite"));
  try {
    db.exec(`
      PRAGMA busy_timeout = 250;
      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY, fingerprint TEXT UNIQUE NOT NULL, createdAt INTEGER NOT NULL,
        kind TEXT NOT NULL, title TEXT NOT NULL, location TEXT NOT NULL, sourceUrl TEXT NOT NULL,
        details TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new'
      );
      CREATE INDEX IF NOT EXISTS requests_inbox ON requests(status, createdAt DESC);
    `);
    return run(db);
  } finally {
    db.close();
  }
}

export function saveMediaRequest({ kind, title, location, sourceUrl, details }: Submission) {
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([kind, title.normalize().toLowerCase(), location, sourceUrl, details]))
    .digest("hex");
  return withInbox(db => {
    // Retried submissions return the original reference without changing its review status.
    const entry = db.prepare(
      "INSERT INTO requests (id, fingerprint, createdAt, kind, title, location, sourceUrl, details) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(fingerprint) DO NOTHING RETURNING id"
    ).get(randomBytes(6).toString("hex"), fingerprint, Date.now(), kind, title, location, sourceUrl, details)
      ?? db.prepare("SELECT id FROM requests WHERE fingerprint = ?").get(fingerprint);
    if (typeof entry?.id !== "string") throw new Error("Request not saved");
    return entry.id;
  });
}

export function listMediaRequests(status: Change["status"], requestedPage = 1) {
  return withInbox(db => {
    const counts = { new: 0, reviewed: 0, resolved: 0 };
    for (const row of db.prepare("SELECT status, count(*) AS total FROM requests GROUP BY status").all()) {
      counts[row.status as Change["status"]] = Number(row.total);
    }
    const pages = Math.max(1, Math.ceil(counts[status] / 25));
    const page = Math.min(pages, Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1);
    const items = db.prepare(
      "SELECT id, createdAt, status, kind, title, location, sourceUrl, details FROM requests " +
      "WHERE status = ? ORDER BY createdAt DESC, rowid DESC LIMIT 25 OFFSET ?"
    ).all(status, (page - 1) * 25) as Entry[];
    return { counts, page, pages, status, items };
  });
}

export function changeMediaRequestStatus({ id, status }: Change) {
  return withInbox(db => Boolean(db.prepare("UPDATE requests SET status = ? WHERE id = ? RETURNING id").get(status, id)));
}

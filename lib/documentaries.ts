import path from "node:path";
import { readFileSnapshot, type FileSnapshot } from "./file-snapshot";
import { DOCUMENTARY_SOURCES, documentaryTitleUrl } from "./documentary-sources.mjs";
import seed from "./data/documentary-listings.json";

type ListingItem = { title: string; url: string; year?: number | null };
type Snapshot = Record<string, { status?: string; importedAt?: string | null; items?: ListingItem[] }>;
const cache: FileSnapshot<Snapshot> = {};
const file = path.resolve(process.env.VOD_DATA_DIR || "public/data", "documentary-listings.json");

export async function loadDocumentaryListings() {
  const local = await readFileSnapshot(file, cache).catch(() => ({} as Snapshot));
  return DOCUMENTARY_SOURCES.map(source => {
    const recent = local[source.id];
    const stored = recent?.items?.length ? recent : (seed as Snapshot)[source.id];
    const items = Array.isArray(stored?.items) ? stored.items.slice(0,24).flatMap(item => {
      const url = documentaryTitleUrl(item?.url, source.url);
      return url && typeof item?.title === "string" ? [{ ...item, url, title: item.title.slice(0,180) }] : [];
    }) : [];
    return { ...source, items, importedAt: stored?.importedAt ?? null };
  });
}

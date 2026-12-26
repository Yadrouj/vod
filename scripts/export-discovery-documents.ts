import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadVodSearchIndex } from "../lib/vod-index";
import { loadSearchMetadata } from "../lib/vod-search-metadata";
import { contentRestriction } from "../lib/content-restrictions.mjs";
import { isAwaitingTitleLinks } from "../lib/title-availability";
import plotClues from "../lib/data/discovery-plot-clues.json";

async function main() {
  const [catalog, metadata] = await Promise.all([loadVodSearchIndex(), loadSearchMetadata()]);
  const root = path.resolve(process.env.VOD_SEMANTIC_DIR || "data/discovery");
  await mkdir(root, { recursive: true });
  const documents = catalog.items.flatMap(card => {
    const id = card.imdbCode || card.id;
    if (!id || contentRestriction(card) || isAwaitingTitleLinks(card)) return [];
    const meta = metadata[id];
    const overview = card.overview?.trim() || (card.persianOverview?.startsWith("دانلود فیلم بدون سانسور") ? "" : card.persianOverview?.trim()) || "";
    const parts = [
      [card.title, card.persianTitle, ...meta?.aliases.slice(0, 4) ?? []].filter(Boolean).join(" | "),
      [card.type, card.year, ...card.genres, ...card.countries, ...card.languages].filter(Boolean).join(" "),
      meta?.people.length ? "Cast and credits: " + meta.people.slice(0, 9).join(", ") : "",
      (plotClues as Record<string,string>)[id] || overview.slice(0, 980),
    ].filter(Boolean);
    return [{id, text: "passage: " + [...new Set(parts)].join(". ")}];
  });
  await writeFile(path.join(root, "semantic-documents.json"), JSON.stringify(documents));
  console.log("Prepared", documents.length, "catalogue documents");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });

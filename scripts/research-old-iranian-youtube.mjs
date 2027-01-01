import { readFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { readLegacyList } from "./scrape-oitn-films.mjs";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const ids = [
  "old-iranian-1358026", "old-iranian-1358006", "old-iranian-1358004",
  "old-iranian-1358020", "old-iranian-1357008", "old-iranian-1357027",
  "old-iranian-1357007", "old-iranian-1355063", "old-iranian-1356009",
  "old-iranian-1356016", "old-iranian-1356030", "old-iranian-1356038",
  "old-iranian-1356052", "old-iranian-1356053", "old-iranian-1357010",
  "old-iranian-1355011", "old-iranian-1355055", "old-iranian-1355057",
  "old-iranian-1355049", "old-iranian-1355022", "old-iranian-1354048",
  "old-iranian-1354049", "old-iranian-1355014",
];

function stringAfter(input, marker) {
  const start = input.indexOf(marker);
  if (start < 0) return null;
  let end = start + marker.length;
  let escaped = false;
  for (; end < input.length; end += 1) {
    const char = input[end];
    if (escaped) { escaped = false; continue; }
    if (char === "\\") { escaped = true; continue; }
    if (char === "\"") break;
  }
  try { return JSON.parse("\"" + input.slice(start + marker.length, end) + "\""); } catch { return null; }
}

export function parseResults(html) {
  const marker = "\"videoRenderer\":{";
  const results = [];
  let cursor = 0;
  while (results.length < 10) {
    const index = html.indexOf(marker, cursor);
    if (index < 0) break;
    cursor = index + marker.length;
    const next = html.indexOf(marker, cursor);
    const chunk = html.slice(index, Math.min(index + 8_000, next < 0 ? html.length : next));
    const videoId = stringAfter(chunk, "\"videoId\":\"");
    const title = stringAfter(chunk, "\"title\":{\"runs\":[{\"text\":\"");
    const channel = stringAfter(chunk, "\"longBylineText\":{\"runs\":[{\"text\":\"");
    const start = chunk.indexOf("\"lengthText\"");
    const lengthArea = start < 0 ? "" : chunk.slice(start, start + 480);
    const length = stringAfter(lengthArea, "\"simpleText\":\"") || stringAfter(lengthArea, "\"label\":\"");
    if (/^[\w-]{11}$/.test(videoId || "") && title && !results.some(result => result.videoId === videoId)) results.push({ videoId, title, channel, length });
  }
  return results;
}

async function main() {
  const selected = process.argv.find(value => value.startsWith("--id="))?.slice(5);
  if (selected && !/^old-iranian-\d{7}$/.test(selected)) throw Error("Invalid film ID");
  const legacy = readLegacyList(await readFile("scripts/data/old-iranian-film-list.txt", "utf8"));
  let selectedIds = selected ? [selected] : ids;
  if (process.argv.includes("--missing")) {
    const { tsImport } = await import("tsx/esm/api");
    const { getClassicPlaybackSources } = await tsImport("../lib/old-iranian-media.ts", import.meta.url);
    const catalog = JSON.parse(await readFile("public/data/vod-old-iranian.json", "utf8"));
    selectedIds = catalog.items.filter(item => !getClassicPlaybackSources(item.id)?.length).map(item => item.id);
  }
  for (const id of selectedIds) {
    await delay(1200);
    try {
      const file = path.join(ROOT, "public", "data", "titles", id + ".json");
      const item = JSON.parse(await readFile(file, "utf8"));
      const persian = legacy.find(entry => entry.id === id);
      const fields = process.argv.includes("--persian") ? [persian?.title, persian?.year] :
        [item.persianTitle || persian?.title, item.title, item.originalTitle, item.persianYear];
      const query = [...new Set(fields.filter(Boolean))].join(" ");
      if (!query) continue;
      const response = await fetch("https://www.youtube.com/results?search_query=" + encodeURIComponent(query + " فیلم کامل"), {
        headers: { "accept-language": "fa-IR,fa;q=0.9,en;q=0.8", "user-agent": "Mozilla/5.0 SarvNema research" },
        signal: AbortSignal.timeout(20_000),
      });
      if (response.status === 429 || response.status === 403) throw Object.assign(Error("Publisher limited requests"), { stop: true });
      if (!response.ok) throw Error("HTTP " + response.status);
      const html = await response.text();
      console.log(JSON.stringify({ id, title: item.title, query, results: parseResults(html) }));
    } catch (error) {
      console.error(id, error.message);
      if (error.stop) throw error;
      process.exitCode = 1;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(error => { console.error(error); process.exitCode = 1; });

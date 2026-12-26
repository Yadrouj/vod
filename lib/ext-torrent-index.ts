import { extEntries, searchExtEntries } from "./ext-torrent-list";
import { validExtSearch, type ImportedTorrent } from "./torrent-links";
import software from "./data/ext-public-results.json";
import films from "./data/ext-film-results.json";
import observations from "./data/ext-observations.json";

// Keep the full catalogue on the server. Individual pages serialize only the
// matching rows, so results are present before hydration or a live request.
type Observation = {
  url: string; category: string; date?: string; seeders?: number; leechers?: number; size?: string;
};
const observed = new Map((observations as Observation[]).map(item => [item.url, item]));
const observedLinks = (apps: boolean) => [...observed.values()]
  .filter(row => (row.category === "Apps") === apps).map(row => row.url);
const filmIndex = extEntries([...observedLinks(false), ...films], Number.MAX_SAFE_INTEGER);
const softwareIndex = extEntries([...observedLinks(true), ...software], Number.MAX_SAFE_INTEGER);
const index = [...filmIndex, ...softwareIndex];

export function indexedExtResults(query: string, type = "all", limit = 50): ImportedTorrent[] {
  if (!validExtSearch(query) || !["all", "movies", "software"].includes(type)) return [];
  const entries = type === "all" ? index : type === "movies" ? filmIndex : softwareIndex;
  return searchExtEntries(entries, query, limit).map(entry => {
    const row = observed.get(entry.url);
    if (!row?.date || Date.now() - Date.parse(row.date) > 7 * 86400_000) return entry;
    return { ...entry, snapshotDate: row.date, seeders: row.seeders, leechers: row.leechers, sizeLabel: row.size };
  });
}

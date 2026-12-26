import { countryAliases } from "./country-discovery";
import { isAwaitingTitleLinks } from "./title-availability";
import type { ReleaseUpdate } from "./release-updates";
import type { VodCard } from "./types";

type Card = VodCard & { releaseDate?: string | null; productionStage?: string | null };
type Release = Pick<ReleaseUpdate, "imdbCode" | "kind" | "status" | "releaseDate" | "eventAt">;
export type IndianShelves = { top: VodCard[]; latest: VodCard[] };
const india = new Set([...countryAliases("IN"), "भारत"]);
const isIndia = (country: string) => india.has(country.trim().toLowerCase());
const shelfSize = 8;
const minVotes = 10_000;

function stableOrder(a: Card, b: Card) {
  return (b.imdbVotes ?? 0) - (a.imdbVotes ?? 0) || b.linksCount - a.linksCount || a.id.localeCompare(b.id);
}

/** Reuse the homepage's compact catalogue. Source refreshes and additions
 * are not release dates, so never present those timestamps as premieres. */
export function indianFilmShelves(
  items: readonly Card[], updates: readonly Release[] = [], now = Date.now(), excluded: ReadonlySet<string> = new Set(),
  full = false,
): IndianShelves {
  const releases = new Map<string, Release>();
  for (const release of updates) {
    if (release.kind !== "film" || !release.imdbCode) continue;
    const previous = releases.get(release.imdbCode);
    if (!previous || release.eventAt > previous.eventAt) releases.set(release.imdbCode, release);
  }

  const year = new Date(now).getUTCFullYear();
  const dates = new Map<Card, number>();
  const candidates = items.filter(item => {
    const id = item.imdbCode || item.id;
    if (item.type !== "movie" || !id || !item.title?.trim() || !item.year || item.year > year || excluded.has(id)
        || !item.posterUrl || item.linksCount <= 0 || isAwaitingTitleLinks(item)) return false;
    if (!item.countries.some(isIndia) && !item.persianCountries?.some(isIndia)) return false;
    const release = releases.get(id);
    if (release?.status === "coming-soon" || /announced|pre.?production|filming|post.?production|unreleased/i.test(item.productionStage || "")) return false;
    const date = Date.parse(item.releaseDate || release?.releaseDate || "");
    if (date > now) return false;
    if (Number.isFinite(date)) dates.set(item, date);
    return true;
  });

  const used = new Set<string>();
  function take(cards: Card[]) {
    const selected: Card[] = [];
    for (const item of cards) {
      const id = item.imdbCode || item.id;
      const title = item.year + ":" + item.title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
      if (used.has(id) || used.has(title)) continue;
      used.add(id);
      used.add(title);
      selected.push(item);
      if (!full && selected.length === shelfSize) break;
    }
    return selected;
  }
  const top = take(candidates.filter(item => (item.imdbVotes ?? 0) >= minVotes && (item.imdbRating ?? 0) > 0)
    .sort((a, b) => b.imdbRating! - a.imdbRating! || stableOrder(a, b)));
  if (full) {
    // Exclude only the titles already visible on the top shelf.
    used.clear();
    take(top.slice(0, shelfSize));
  }
  const latest = take(candidates.sort((a, b) => b.year! - a.year!
    || (dates.get(b) ?? 0) - (dates.get(a) ?? 0) || stableOrder(a, b)));
  return { top, latest };
}

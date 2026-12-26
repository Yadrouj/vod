import { facetValue } from "./catalog-facets.mjs";
import { isAwaitingTitleLinks } from "./title-availability";
import type { VodCard } from "./types";

/** The international row represents a different production country with each pick. */
export function worldCinema(items: readonly VodCard[], featured: ReadonlySet<string>, now = Date.now(), limit = 12) {
  const year = new Date(now).getUTCFullYear();
  const countries = new Set<string>();
  const ids = new Set<string>();
  const films: VodCard[] = [];
  const ranked = items.filter(item => item.type === "movie" && item.posterUrl && item.title.trim()
    && item.year && item.year <= year && item.imdbCode && !featured.has(item.imdbCode)
    && item.linksCount > 0 && !isAwaitingTitleLinks(item)
    && (item.imdbVotes ?? 0) >= 10_000 && (item.imdbRating ?? 0) >= 7)
    .sort((a, b) => b.imdbRating! - a.imdbRating! || b.imdbVotes! - a.imdbVotes! || a.imdbCode.localeCompare(b.imdbCode));
  for (const film of ranked) {
    const country = facetValue("country", film.countries[0]);
    if (!country || country === "India" || country === "Iran" || countries.has(country) || ids.has(film.imdbCode)) continue;
    countries.add(country);
    ids.add(film.imdbCode);
    films.push(film);
    if (films.length === limit) break;
  }
  return films;
}

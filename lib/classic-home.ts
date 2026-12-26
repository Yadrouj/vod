import { classicSource } from "./classic-sources";
import type { VodCard } from "./types";

type Candidate = Pick<VodCard, "imdbCode" | "posterUrl" | "year" | "imdbVotes">;

// Archive cards may have zero links before the reviewed sources are applied on /watch.
export function classicHomeFilms(archive: readonly Candidate[], featured: ReadonlySet<string>) {
  return archive.flatMap(({ imdbCode, posterUrl, year, imdbVotes }) => {
    const source = classicSource(imdbCode);
    if (!source || !posterUrl || featured.has(imdbCode)) return [];
    if (!source.files.length && !(source.checkedAt && (source.aparat || source.archiveId))) return [];
    return [{
      imdbCode, posterUrl, year, votes: imdbVotes ?? 0, fa: source.fa, en: source.en,
      persianYear: source.year, direct: source.files.length > 0,
    }];
  }).sort((a, b) => b.votes - a.votes || a.imdbCode.localeCompare(b.imdbCode)).slice(0, 8);
}

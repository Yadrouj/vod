import type { VodCard } from './types';
import type { TrendingTitle } from './imdb-trending';
import { heroBackdropUrl, isValidatedHeroArtwork, type HeroArtwork } from './hero-art';

export const LANDING_FILM_HERO_LIMIT = 4;
export type LandingFilmHero = VodCard & { popularity?: TrendingTitle['popularity'] };

/** A short movie-only MOVIEmeter feed. An indexed/recent snapshot is useful
 * during an upstream outage, but never becomes a fabricated "today" ranking. */
export function selectLandingFilmHero(trends: TrendingTitle[], catalog: VodCard[], artwork: Record<string, HeroArtwork>, now = Date.now()): LandingFilmHero[] {
  const byId = new Map(catalog.filter(item => item.type === 'movie' && item.linksCount > 0).map(item => [item.imdbCode, item]));
  const titles = new Set<string>(), images = new Set<string>();
  const result: LandingFilmHero[] = [];
  const add = (card: VodCard, popularity?: TrendingTitle['popularity']) => {
    const art = artwork[card.imdbCode];
    if (!isValidatedHeroArtwork(art) || titles.has(card.imdbCode) || images.has(art.url)) return;
    const backdropUrl = heroBackdropUrl({ ...card, heroArt: art });
    if (!backdropUrl) return;
    titles.add(card.imdbCode); images.add(backdropUrl);
    result.push({ ...card, backdropUrl, ...(popularity ? { popularity } : {}) });
  };
  const eligible = trends.filter(item => {
    const age = now - Date.parse(item.popularity.observedAt);
    return item.type === 'movie' && item.popularity.kind === 'movie' && age >= 0 && age < 7 * 86400_000;
  }).sort((a,b) => Number(b.popularity.current) - Number(a.popularity.current) || a.popularity.rank - b.popularity.rank);
  for (const trend of eligible) {
    const live = byId.get(trend.imdbCode);
    if (live) add(live, trend.popularity);
    if (result.length === LANDING_FILM_HERO_LIMIT) break;
  }
  // Do not add unrelated fillers when three ranked, well-illustrated films
  // already suffice. With no usable chart, retain a small honest watchlist.
  if (result.length < 3) for (const card of catalog) {
    if (byId.has(card.imdbCode)) add(card);
    if (result.length === LANDING_FILM_HERO_LIMIT) break;
  }
  return result;
}

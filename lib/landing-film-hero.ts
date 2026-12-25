import type { VodCard } from './types';
import type { TrendingTitle } from './imdb-trending';
import { heroBackdropUrl, isValidatedHeroArtwork, type HeroArtwork } from './hero-art';
import { isAwaitingTitleLinks } from './title-availability';

export const LANDING_FILM_HERO_LIMIT = 4;
export type LandingFilmHero = VodCard & {
  feature?: 'premiere' | 'india' | 'classics';
  popularity?: TrendingTitle['popularity'];
};

// Editorial stills are bundled with the app so the opening image does not wait on a mirror.
const picks = [
  {
    id: 'tt13918446', type: 'series', feature: 'premiere',
    url: '/media/hero/tt13918446-hbo-20261225.jpg', width: 1920, height: 1081,
    sourceUrl: 'https://www.harrypotter.com/news/watch-the-new-teaser-trailer-for-hbo-original-series-harry-potter-and-the-philosophers-stone',
  },
  {
    id: 'tt23849204', type: 'movie', feature: 'india',
    url: '/media/hero/tt23849204-imdb-20261225.jpg', width: 1920, height: 1080,
    sourceUrl: 'https://www.imdb.com/title/tt23849204/mediaviewer/rm584825858/',
  },
  {
    id: 'old-iranian-1348046', type: 'movie', feature: 'classics',
    url: '/media/hero/old-iranian-1348046-iffr-20261225.jpg', width: 2048, height: 1153,
    sourceUrl: 'https://iffr.com/en/iffr/1972/films/the-cow',
  },
] as const;

/** Lead with available editorial picks, then fill from the movie chart. Only chart
 * entries carry a rank, so a feature never inherits a stale or unrelated rank. */
export function selectLandingFilmHero(trends: TrendingTitle[], catalog: VodCard[], artwork: Record<string, HeroArtwork>, now = Date.now()): LandingFilmHero[] {
  const byId = new Map(catalog.filter(item => item.linksCount > 0 && !isAwaitingTitleLinks(item)).map(item => [item.imdbCode, item]));
  const titles = new Set<string>(), images = new Set<string>();
  const result: LandingFilmHero[] = [];
  const add = (card: VodCard, art: HeroArtwork, badges: Pick<LandingFilmHero, 'feature' | 'popularity'> = {}) => {
    if (!isValidatedHeroArtwork(art) || titles.has(card.imdbCode) || images.has(art.url)) return;
    const backdropUrl = heroBackdropUrl({ ...card, heroArt: art });
    if (!backdropUrl) return;
    titles.add(card.imdbCode); images.add(backdropUrl);
    result.push({ ...card, backdropUrl, ...badges });
  };
  for (const pick of picks) {
    const card = byId.get(pick.id);
    if (card?.type === pick.type) {
      add(card, { ...pick, provider: 'catalog', validatedAt: '2026-12-25' }, { feature: pick.feature });
    }
  }
  const eligible = trends.filter(item => {
    const age = now - Date.parse(item.popularity.observedAt);
    return item.type === 'movie' && item.popularity.kind === 'movie' && age >= 0 && age < 7 * 86400_000;
  }).sort((a,b) => Number(b.popularity.current) - Number(a.popularity.current) || a.popularity.rank - b.popularity.rank);
  for (const trend of eligible) {
    const live = byId.get(trend.imdbCode);
    if (live?.type === 'movie') add(live, artwork[live.imdbCode], { popularity: trend.popularity });
    if (result.length === LANDING_FILM_HERO_LIMIT) break;
  }
  // Do not add unrelated fillers when three ranked, well-illustrated films
  // already suffice. With no usable chart, retain a small honest watchlist.
  if (result.length < 3) for (const card of catalog) {
    if (card.type === 'movie' && byId.has(card.imdbCode)) add(card, artwork[card.imdbCode]);
    if (result.length === LANDING_FILM_HERO_LIMIT) break;
  }
  return result;
}

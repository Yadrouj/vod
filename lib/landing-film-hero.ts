import type { VodCard } from './types';
import type { Locale } from './i18n';
import type { TrendingTitle } from './imdb-trending';
import { heroBackdropUrl, isValidatedHeroArtwork, type HeroArtwork } from './hero-art';
import { isAwaitingTitleLinks } from './title-availability';

export const LANDING_FILM_HERO_LIMIT = 8;
export type LandingFilmHero = VodCard & {
  feature?: 'premiere' | 'india' | 'classics' | 'world' | 'sunrise';
  popularity?: TrendingTitle['popularity'];
  top250?: { rank: number; reviewedOn: string; heading: string; synopsis: string };
};

// Editorial stills are bundled with the app so the opening image does not wait on a mirror.
const picks = [
  {
    id: 'tt32558705', type: 'movie', feature: 'sunrise',
    url: '/media/hero/tt32558705-tmdb-20261230.jpg', width: 1920, height: 1080,
    sourceUrl: 'https://image.tmdb.org/t/p/original/tiSGcP36GfjqEcyAO9nY4xJvlB1.jpg',
    validatedAt: '2026-12-30',
  },
  {
    id: 'tt13918446', type: 'series', feature: 'premiere',
    validatedAt: '2026-12-25',
    url: '/media/hero/tt13918446-hbo-20261225.jpg', width: 1920, height: 1081,
    sourceUrl: 'https://www.harrypotter.com/news/watch-the-new-teaser-trailer-for-hbo-original-series-harry-potter-and-the-philosophers-stone',
  },
  {
    id: 'tt23849204', type: 'movie', feature: 'india',
    validatedAt: '2026-12-25',
    url: '/media/hero/tt23849204-imdb-20261225.jpg', width: 1920, height: 1080,
    sourceUrl: 'https://www.imdb.com/title/tt23849204/mediaviewer/rm584825858/',
  },
  {
    id: 'old-iranian-1348046', type: 'movie', feature: 'classics',
    validatedAt: '2026-12-25',
    url: '/media/hero/old-iranian-1348046-iffr-20261225.jpg', width: 2048, height: 1153,
    sourceUrl: 'https://iffr.com/en/iffr/1972/films/the-cow',
  },
] as const;

// Reviewed Dec 25 against https://www.imdb.com/chart/top/?view=grid (indexed Dec 24).
// Rank is a dated snapshot. Ratings and vote counts come from the active catalog.
const topFilms = [
  {
    id: 'tt0111161', rank: 1, still: 'rm2250080256', height: 1080,
    fa: ['رستگاری در شاوشنک', 'اندی در زندان شاوشنک با رد آشنا می‌شود. دوستی آن‌ها در گذر سال‌ها امید را زنده نگه می‌دارد.'],
    hi: ['द शॉशैंक रिडेम्प्शन', 'शॉशैंक जेल में ऐंडी की मुलाक़ात रेड से होती है। बरसों की दोस्ती दोनों की उम्मीद ज़िंदा रखती है।'],
    en: ['The Shawshank Redemption', 'At Shawshank prison, a quiet banker befriends a man who can get almost anything behind bars.'],
  },
  {
    id: 'tt0068646', rank: 2, still: 'rm1879170050', height: 1080,
    fa: ['پدرخوانده', 'مایکل کورلئونه می‌خواهد راه خودش را برود. سوءقصد به جان پدرش او را دوباره به قلب خانواده می‌کشاند.'],
    hi: ['द गॉडफ़ादर', 'माइकल कोर्लियोने अपने परिवार के कारोबार से दूर रहना चाहता है। पिता पर हुए एक हमले से सब बदल जाता है।'],
    en: ['The Godfather', 'Michael Corleone wants a life outside the family business. Then someone tries to kill his father.'],
  },
  {
    id: 'tt0468569', rank: 3, still: 'rm3252125696', height: 818,
    fa: ['شوالیهٔ تاریکی', 'بتمن و دادستان تازهٔ گاتهام به تبهکاران شهر نزدیک شده‌اند که جوکر قواعد بازی را تغییر می‌دهد.'],
    hi: ['द डार्क नाइट', 'बैटमैन और गॉथम के नए सरकारी वकील शहर के अपराधियों पर शिकंजा कसते हैं। तभी जोकर खेल पलट देता है।'],
    en: ['The Dark Knight', 'Batman and Gotham’s new district attorney have the city’s crime bosses on the run. The Joker has other plans.'],
  },
  {
    id: 'tt0167260', rank: 5, still: 'rm1319665664', height: 1274,
    fa: ['ارباب حلقه‌ها · بازگشت پادشاه', 'گوندور در محاصره است. فرودو و سم برای نابودی حلقه به دامنهٔ کوه هلاکت می‌رسند.'],
    hi: ['द रिटर्न ऑफ़ द किंग', 'गोंडोर पर हमला हो चुका है। उधर फ़्रोडो और सैम अंगूठी को नष्ट करने के लिए माउंट डूम की ओर बढ़ते हैं।'],
    en: ['The Return of the King', 'Gondor is under siege. Far beyond its walls, Frodo and Sam carry the Ring into the heart of Mordor.'],
  },
  {
    id: 'tt0110912', rank: 9, still: 'rm580825088', height: 1277,
    fa: ['داستان عامه‌پسند', 'در لس‌آنجلس، سرنوشت دو آدمکش، یک بوکسور و یک زوج سارق به شکلی عجیب به هم گره می‌خورد.'],
    hi: ['पल्प फ़िक्शन', 'लॉस ऐंजिलिस में दो भाड़े के क़ातिलों, एक मुक्केबाज़ और एक लुटेरे जोड़े की कहानियाँ आपस में उलझती हैं।'],
    en: ['Pulp Fiction', 'A boxer, two hitmen and a couple of diner robbers cross paths on a strange day in Los Angeles.'],
  },
] as const;

/** Lead with available editorial picks, then fill from the movie chart. Only chart
 * entries carry a rank, so a feature never inherits a stale or unrelated rank. */
export function selectLandingFilmHero(trends: TrendingTitle[], catalog: VodCard[], artwork: Record<string, HeroArtwork>, now = Date.now(), locale: Locale = 'fa'): LandingFilmHero[] {
  const byId = new Map(catalog.filter(item => item.linksCount > 0 && !isAwaitingTitleLinks(item)).map(item => [item.imdbCode, item]));
  const titles = new Set<string>(), images = new Set<string>();
  const result: LandingFilmHero[] = [];
  const add = (card: VodCard, art: HeroArtwork, badges: Pick<LandingFilmHero, 'feature' | 'popularity' | 'top250'> = {}) => {
    if (!isValidatedHeroArtwork(art) || titles.has(card.imdbCode) || images.has(art.url)) return;
    const backdropUrl = heroBackdropUrl({ ...card, heroArt: art });
    if (!backdropUrl) return;
    titles.add(card.imdbCode); images.add(backdropUrl);
    result.push({ ...card, backdropUrl, ...badges });
  };
  const worldPick = locale === 'en' && byId.get('tt33764258');
  if (worldPick && worldPick.type === 'movie') add(worldPick, artwork[worldPick.imdbCode], { feature: 'world' });
  const [sunrise, premiere, india, classics] = picks;
  const order = locale === 'hi' ? [india, sunrise, premiere, classics] : picks;
  for (const pick of order) {
    const card = byId.get(pick.id);
    if (card?.type === pick.type) {
      add(card, { ...pick, provider: 'catalog' }, { feature: pick.feature });
    }
  }
  for (const film of topFilms) {
    if (result.length === LANDING_FILM_HERO_LIMIT) break;
    const item = byId.get(film.id);
    if (item?.type !== 'movie') continue;
    const [heading, synopsis] = film[locale];
    add(item, {
      provider: 'catalog', url: `/media/hero/${film.id}-top250-20261225.jpg`,
      width: 1920, height: film.height, validatedAt: '2026-12-25',
      sourceUrl: `https://www.imdb.com/title/${film.id}/mediaviewer/${film.still}/`,
    }, { top250: { rank: film.rank, reviewedOn: '2026-12-25', heading, synopsis } });
  }
  if (result.length >= LANDING_FILM_HERO_LIMIT) return result;
  const eligible = trends.filter(item => {
    const age = now - Date.parse(item.popularity.observedAt);
    return item.type === 'movie' && item.popularity.kind === 'movie' && age >= 0 && age < 7 * 86400_000;
  }).sort((a,b) => Number(b.popularity.current) - Number(a.popularity.current) || a.popularity.rank - b.popularity.rank);
  for (const trend of eligible) {
    const live = byId.get(trend.imdbCode);
    if (live?.type === 'movie') add(live, artwork[live.imdbCode], { popularity: trend.popularity });
    if (result.length === LANDING_FILM_HERO_LIMIT) break;
  }
  // Fill only missing slots from verified catalog art.
  if (result.length < LANDING_FILM_HERO_LIMIT) for (const card of catalog) {
    if (card.type === 'movie' && byId.has(card.imdbCode)) add(card, artwork[card.imdbCode]);
    if (result.length === LANDING_FILM_HERO_LIMIT) break;
  }
  return result;
}

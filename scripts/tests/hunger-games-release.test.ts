import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { applyCurrentVideoReleaseIndex, mergeCurrentVideoRelease } from '../../lib/current-video-release';
import { selectLandingFilmHero } from '../../lib/landing-film-hero';
import { playableLinks } from '../../lib/link-labels';
import type { VodCatalogIndex, VodItem, VodLink } from '../../lib/types';

const id = 'tt32558705';
const empty = { items: [], sections: [], totalTitles: 0, generatedAt: '2026-12-29T00:00:00Z' } as unknown as VodCatalogIndex;

test('Sunrise supplements live editions once, with permanent publisher references', () => {
  const item = mergeCurrentVideoRelease(null, id);
  assert.ok(item);
  assert.equal(item.year, 2026);
  assert.equal(item.runtimeMinutes, 158);
  assert.deepEqual(item.curatedSourcePages?.map(page => new URL(page).hostname).sort(),
    ['familymovie.tr', 'www.moviesho.com', 'zardfilm.in']);
  assert.equal(playableLinks(item.links).length, 6);
  for (const source of ['moviesho', 'zardfilm']) {
    const links: VodLink[] = item.links.filter(link => link.sourceProvider === source);
    assert.deepEqual(links.map(link => link.quality), ['1080p', '720p', '480p']);
    assert.ok(links.every(link => link.verifiedAt && link.url.endsWith('.mkv') && link.url.includes('Reaping.2026')));
  }
  const existing = { ...item, links: [{ ...item.links[0], url: 'https://example.org/a.mkv', sourceProvider: 'f2my' }],
    overview: 'دانلود فیلم دانلود فیلم دانلود فیلم', persianTitle: 'بازی های گرسنگی', imdbRating: 7.4 } satisfies VodItem;
  const merged = mergeCurrentVideoRelease(mergeCurrentVideoRelease(existing, id), id);
  assert.equal(merged?.links.length, 7);
  assert.equal(merged?.links[0].sourceProvider, 'f2my');
  assert.equal(merged?.overview, item.overview);
  assert.equal(merged?.imdbRating, existing.imdbRating);
  assert.equal(merged?.persianTitle, item.persianTitle);
});

test('Sunrise has one search result and a playable high-resolution banner in every language', async () => {
  const index = applyCurrentVideoReleaseIndex(applyCurrentVideoReleaseIndex(empty));
  const found = index.items.filter(item => item.imdbCode === id);
  assert.equal(found.length, 1);
  const item = found[0];
  const catalog = [item, ...['tt23849204','tt33764258'].map(code => ({ ...item, id: code, imdbCode: code }))];
  const art = { tt33764258: { url: '/media/hero/world.jpg', width: 1920, height: 1080,
    validatedAt: '2026-12-30', provider: 'catalog' as const, sourceUrl: 'https://www.imdb.com/' } };
  for (const locale of ['fa','en','hi'] as const) {
    const picks = selectLandingFilmHero([], catalog, art, Date.now(), locale);
    assert.equal(picks[locale === 'fa' ? 0 : 1].imdbCode, id);
    assert.equal(picks.filter(p => p.feature === 'sunrise').length, 1);
  }
  const [banner] = selectLandingFilmHero([], found, {});
  assert.equal(banner.backdropUrl, item.backdropUrl);
  const artSize = await sharp('public' + banner.backdropUrl).metadata();
  assert.deepEqual([artSize.width, artSize.height], [1920,1080]);
  const poster = await sharp('public' + item.posterUrl).metadata();
  assert.ok(poster.height > poster.width);
  assert.deepEqual(selectLandingFilmHero([], [{ ...item, fullLengthLinksCount: 0 }], {}), []);
});

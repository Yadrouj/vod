import test from 'node:test';
import assert from 'node:assert/strict';
import { CHRISTMAS_START, CHRISTMAS_END, nextSeasonTransition, siteSeason, seasonClock, seasonSnapshot } from '../../lib/site-season';
import { mergeCurrentVideoRelease } from '../../lib/current-video-release';
import { playableLinks } from '../../lib/link-labels';
import { includeVideoArrivals } from '../../lib/release-updates';

test('Christmas starts and expires at Tehran midnight for open and new tabs', () => {
  assert.equal(CHRISTMAS_END - CHRISTMAS_START, 10 * 86400000);
  assert.equal(siteSeason(CHRISTMAS_START - 1, ''), undefined);
  assert.equal(nextSeasonTransition(CHRISTMAS_START - 1, ''), CHRISTMAS_START);
  assert.equal(siteSeason(CHRISTMAS_START, ''), 'christmas');
  assert.equal(nextSeasonTransition(CHRISTMAS_START, ''), CHRISTMAS_END);
  assert.equal(siteSeason(CHRISTMAS_END - 1, ''), 'christmas');
  assert.equal(siteSeason(CHRISTMAS_END, ''), undefined);
  assert.equal(nextSeasonTransition(CHRISTMAS_END, ''), null);
});

test('the ten-day window takes precedence over a stale Yalda override', () => {
  assert.equal(siteSeason(CHRISTMAS_START - 1, 'always'), 'yalda');
  assert.equal(nextSeasonTransition(CHRISTMAS_START - 1, 'always'), CHRISTMAS_START);
  assert.equal(siteSeason(CHRISTMAS_START, 'always'), 'christmas');
  assert.equal(siteSeason(CHRISTMAS_END - 1, 'off'), 'christmas');
  assert.equal(nextSeasonTransition(CHRISTMAS_END - 1, 'always'), CHRISTMAS_END);
  assert.equal(siteSeason(CHRISTMAS_END, 'always'), 'yalda');
});

test('an inaccurate browser date cannot remove the server theme during hydration or extend it on resume', () => {
  for (const year of [2024, 2031]) {
    let local = Date.UTC(year, 5, 1);
    const initial = seasonSnapshot('', CHRISTMAS_START - 1);
    const clock = seasonClock(initial.serverTime, () => local);
    assert.equal(siteSeason(clock.now()), initial.season);
    local++;
    assert.equal(siteSeason(clock.now()), 'christmas');
    assert.equal(nextSeasonTransition(clock.now(), ''), CHRISTMAS_END);
    local += 10 * 86400000;
    assert.equal(siteSeason(clock.now()), undefined);
    assert.equal(nextSeasonTransition(clock.now(), ''), null);
  }
});

test('Harry Potter has two distinct season-one entries, while Mine has two alternate encodes', () => {
  const series = mergeCurrentVideoRelease(null, 'tt13918446');
  const mine = mergeCurrentVideoRelease(null, 'tt3707104');
  assert.equal(series?.type, 'series');
  const episodes = playableLinks(series?.links, { isSeries: true });
  assert.deepEqual(episodes.map(link => [link.season, link.episode, link.quality].join('/')).sort(),
    ['1/1/1080p', '1/1/720p', '1/2/1080p', '1/2/720p']);
  assert.deepEqual(playableLinks(mine?.links).map(link => link.quality), ['720p','1080p']);
});

test('updates show new titles once, without relisting repaired films as new', () => {
  const snapshot = includeVideoArrivals({
    generatedAt: new Date(0).toISOString(), sources: [], bootstrap: true, items: [],
    summary: { catalogTitles: 0, available: 0, comingSoon: 0, newEvents: 0, imdbCandidates: 0 },
  });
  const rows = includeVideoArrivals(snapshot).items;
  assert.equal(rows.filter(item => item.imdbCode === 'tt13918446').length, 1);
  assert.ok(rows.every(item => item.status === 'available' && item.linksCount > 0));
  assert.ok(!rows.some(item => item.imdbCode === 'tt3707104'));
});

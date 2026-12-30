import test from 'node:test';
import assert from 'node:assert/strict';
import { listFamilyMoviePages, matchFamilyMoviePages } from '../refresh-familymovie-pages.mjs';

const show = { title: 'Harry Potter', year: '2026', type: 'series' };
const summary = { ...show, id: 'u_my38jks0_b3fzi' };
const card = { ...show, type: 'tvSeries', year: 2026, imdbCode: 'tt13918446' };

test('only one exact publisher and catalog match can supply a stable alternate ID', () => {
  const match = (cards, summaries) => matchFamilyMoviePages(cards, summaries).pages;
  assert.deepEqual(match([card], [{ ...summary, downloads: [{ url: 'signed' }] }]), { tt13918446: summary.id });
  assert.deepEqual(match([card, { ...card, imdbCode: 'tt555551' }], [summary]), {});
  assert.deepEqual(match([card], [summary, { ...summary, id: 'same-name' }]), {});
  assert.deepEqual(match([{ ...card, sourcePageUrl: 'https://familymovie.tr/?movie=primary' }], [summary]), {});
  for (const change of [{ type: 'movie' }, { year: '2025' }, { title: 'Harry Potter 2' }, { id: 'bad&query' },
    { imdbId: 'tt555551' }, { type: 'other' }]) {
    assert.deepEqual(match([card], [{ ...summary, ...change }]), {});
  }
});

test('public listing scan follows the actual offsets, omits private fields and rejects incomplete pages', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    assert.equal(options.redirect, 'error');
    if (url.endsWith('robots.txt')) return new Response('User-agent: *\nAllow: /');
    const offset = Number(new URL(url).searchParams.get('offset'));
    calls.push(offset);
    return Response.json({ total: 2, hasMore: offset === 0,
      items: [{ ...summary, id: 'id_' + offset, requester: { name: 'not needed' } }] });
  };
  const wait = async () => {};
  const summaries = await listFamilyMoviePages({ fetchImpl, wait });
  assert.deepEqual(calls, [0, 1]);
  assert.deepEqual(summaries.map(row => row.id), ['id_0', 'id_1']);
  assert.ok(summaries.every(row => !('requester' in row)));
  await assert.rejects(listFamilyMoviePages({ wait, fetchImpl: async () =>
    new Response('User-agent: *\nDisallow: /api/') }), /disallows/);
  await assert.rejects(listFamilyMoviePages({ wait, fetchImpl: async () =>
    Response.json({ total: 2, items: [summary], hasMore: false }) }), /Incomplete/);
  await assert.rejects(listFamilyMoviePages({ wait, fetchImpl: async () =>
    Response.json({ total: 2, items: [summary], hasMore: true }) }), /repeated/);
});

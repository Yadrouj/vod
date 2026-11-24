import test from 'node:test';
import assert from 'node:assert/strict';
import { createMusicLandingSelection, musicRecordingKeys } from '../../lib/music-landing-selection';
import type { MusicTrack } from '../../lib/music-types';

function track(id: string, overrides: Partial<MusicTrack> = {}): MusicTrack {
  const artist = { slug: 'singer', name: 'خواننده', sourceUrl: 'https://publisher.test/' };
  return { id, kind: 'track', title: `آهنگ ${id}`, persianTitle: `آهنگ ${id}`, artist, artists: [artist],
    coverUrl: null, description: null, sourceUrl: 'https://publisher.test/', publishedAt: null, category: 'پاپ',
    folder: { root: 'Music', year: null, month: null, day: null },
    sources: [{ url: `https://files.test/${id}.mp3`, kind: 'stream', label: 'ناشر', available: true }], ...overrides };
}

test('hero, featured and every later rail own different recordings, not merely different provider IDs', () => {
  const selection = createMusicLandingSelection();
  const song = track('one', { title: 'باران', persianTitle: 'باران' });
  assert.equal(selection.take([song], 1).length, 1);
  const duplicate = track('other-provider', { title: 'خواننده - باران', persianTitle: 'باران' });
  assert.deepEqual(selection.take([duplicate, track('two'), track('three')], 2).map(t => t.id), ['two', 'three']);
  assert.deepEqual(selection.take([song, duplicate, track('two'), track('three')], 12), []);
});

test('same files and aliases are detected even when titles differ; signed queries do not create songs', () => {
  const selection = createMusicLandingSelection();
  selection.take([track('first', { idAliases: ['legacy'], sources: [{ url: 'https://files.test/song.mp3?token=old', label: 'Publisher', kind: 'stream' }] })], 1);
  assert.deepEqual(selection.take([track('legacy'), track('different', { sources: [{ url: 'https://files.test/song.mp3?token=new', label: 'Publisher', kind: 'stream' }] })], 12), []);
});

test('Persian spelling variants deduplicate, but a different performer, remix and AI version remain distinct', () => {
  const selection = createMusicLandingSelection();
  const singer = { slug: 'mahas-ti', name: 'مهستی', sourceUrl: 'https://publisher.test/' };
  const first = track('first', { title: 'يادگاري', persianTitle: 'يادگاري', artist: singer, artists: [singer] });
  selection.take([first], 1);
  const copy = track('copy', { title: 'یادگاری', persianTitle: 'یادگاری', artist: singer, artists: [singer] });
  const other = track('other', { title: 'یادگاری', persianTitle: 'یادگاری' });
  const remix = track('remix', { ...first, id: 'remix', title: 'یادگاری ریمیکس', persianTitle: 'یادگاری ریمیکس', sources: track('remix').sources });
  assert.deepEqual(selection.take([copy, other, remix], 12).map(t => t.id), ['other', 'remix']);
});

test('duplicates are removed BEFORE limiting; the next unique songs fill the rail', () => {
  const selection = createMusicLandingSelection();
  selection.take([track('a'), track('b')], 2);
  const candidates = [track('a'), track('a'), track('b'), track('c'), track('d'), track('e')];
  const pick = (tracks: MusicTrack[], limit: number) => [...tracks].reverse().slice(0, limit);
  assert.deepEqual(selection.take(candidates, 2, pick).map(t => t.id), ['e', 'd']);
  assert.deepEqual(selection.take(candidates, 2).map(t => t.id), ['c']);
});

test('one request does not deplete the next visitor, and inputs remain unchanged', () => {
  const candidates = [track('a'), track('b')];
  const original = JSON.stringify(candidates);
  assert.equal(createMusicLandingSelection().take(candidates, 12).length, 2);
  assert.equal(createMusicLandingSelection().take(candidates, 12).length, 2);
  assert.equal(JSON.stringify(candidates), original);
  assert.ok(musicRecordingKeys(track('bad', { sources: [{ url: 'not a url', label: '', kind: 'stream' }] })).length);
});

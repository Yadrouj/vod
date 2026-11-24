import test from 'node:test';
import assert from 'node:assert/strict';
import { regionalMusic, regionalMusicReleases } from '../../lib/regional-music-collections';
import { applyMusicReleaseBundle } from '../../lib/bundled-music-release';
import { musicPlaylistGroups } from '../../components/music-playlist-groups';
import { createMusicLandingSelection } from '../../lib/music-landing-selection';
import type { MusicIndex } from '../../lib/music-types';

test('five requested collections have exact verified tracks, source pages, covers and no repeated members', () => {
  assert.equal(regionalMusic.playlists.length, 5);
  assert.ok(regionalMusic.tracks.length > 250);
  const byId = new Map(regionalMusic.tracks.map(track => [track.id, track]));
  assert.ok(regionalMusic.tracks.every(track => !/\(هوش مصنوعی\).*\(هوش مصنوعی\)/.test(track.title)));
  assert.equal(byId.size, regionalMusic.tracks.length);
  for (const playlist of regionalMusic.playlists) {
    assert.ok(playlist.trackIds.length > 10);
    assert.equal(new Set(playlist.trackIds).size, playlist.trackIds.length);
    assert.ok(playlist.covers.length > 0);
    for (const id of playlist.trackIds) {
      const track = byId.get(id)!;
      assert.ok(track, `${id} resolves in this collection, not only in the full archive`);
      assert.ok(track.title && track.artist.name && track.coverUrl);
      assert.ok(track.sources.length > 0);
      for (const source of track.sources) {
        assert.equal(source.available, true);
        assert.ok(Number.isFinite(Date.parse(source.checkedAt!)));
        assert.match(source.sourcePageUrl!, /^https:\/\/(?:www\.jenab-music\.com|musicdel\.ir)\//);
        assert.match(source.url, /^https:\/\/(?:sv\.jenab-music\.com|dl\.musicdel\.ir)\//);
      }
    }
  }
  const lori = regionalMusic.playlists.find(playlist => playlist.id === 'regional-lori')!;
  assert.equal(lori.publishers?.length, 2);
  assert.ok(lori.trackIds.some(id => byId.get(id)!.sources.some(source => source.provider === 'musicdel')));
  assert.equal(musicPlaylistGroups(regionalMusic.playlists)[0].playlists.length, 5);
});

test('synthetic collection is explicitly labelled and never filed as an original singer performance', () => {
  const playlist = regionalMusic.playlists.find(playlist => playlist.id === 'regional-ai')!;
  for (const id of playlist.trackIds) {
    const track = regionalMusic.tracks.find(track => track.id === id)!;
    assert.equal(track.artist.slug, 'ai-recreations');
    assert.match(track.title, /هوش مصنوعی/);
    assert.match(track.description!, /اجرای اصیل|آثار اصیل/);
  }
});

test('bounded regional overlays are idempotent and maintain artist/category membership without editing base data', () => {
  const base: MusicIndex = { version: 1, source: 'multi-source', updatedAt: '2020-01-01',
    scanned: { musicPages: 0, videoPages: 0, full: true }, tracks: [], artists: [], categories: [] };
  assert.ok(regionalMusicReleases.every(bundle => bundle.tracks.length <= 180));
  const result = regionalMusicReleases.reduce((index, bundle) => applyMusicReleaseBundle(index, bundle), base);
  assert.equal(result.tracks.length, regionalMusic.tracks.length);
  assert.equal(base.tracks.length, 0);
  assert.equal(regionalMusicReleases.reduce((index, bundle) => applyMusicReleaseBundle(index, bundle), result).tracks.length, result.tracks.length);
  for (const track of regionalMusic.tracks) {
    assert.ok(result.artists.find(artist => artist.slug === track.artist.slug)?.trackIds.includes(track.id));
    assert.ok(result.categories.includes(track.category));
  }
  const selection = createMusicLandingSelection();
  const first = selection.take(result.tracks, 12);
  const next = selection.take(result.tracks, 12);
  assert.equal(first.length, 12);
  assert.equal(next.length, 12);
  assert.ok(next.every(track => !first.some(previous => previous.id === track.id)));
});

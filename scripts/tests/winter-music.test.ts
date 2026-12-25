import assert from 'node:assert/strict';
import test from 'node:test';
import release from '../../lib/data/media-refresh-2026-12-25-evening-music.json';
import { winterTracks, winterCollections } from '../../lib/winter-music';
import { loadMoodPlaylists, resolveMoodPlaylistTracks } from '../../lib/mood-playlists';

test('the evening music refresh retains attributed records with verified metadata', () => {
  const tracks = new Map(release.tracks.map(track => [track.id, track]));
  assert.equal(tracks.size, release.tracks.length);
  assert.equal(new Set(release.newTrackIds).size, release.newTrackIds.length);
  for (const id of release.newTrackIds) assert.ok(tracks.has(id));
  for (const track of tracks.values()) {
    assert.ok(track.artist.slug && track.artist.name && track.sources.length);
    for (const source of track.sources) {
      assert.equal(source.available, true);
      assert.equal(source.verification, 'headers-v1');
      assert.ok(Number.isFinite(Date.parse(source.checkedAt)));
      const url = new URL(source.url);
      assert.equal(url.protocol, 'https:');
      assert.match(url.pathname, track.kind === 'video' ? /\.(mp4|webm)$/i : /\.(m4a|mp3|aac)$/i);
    }
  }
});

test('the compact playlist and the public collection resolve to the same tracks', async () => {
  const index = await loadMoodPlaylists();
  const all = new Set<string>();
  for (const item of winterCollections) {
    assert.equal(index.playlists.filter(p => p.id === item.id).length, 1);
    const tracks = await resolveMoodPlaylistTracks(item, item.trackIds);
    assert.deepEqual(tracks.map(t => t.id), item.trackIds);
    assert.equal(new Set(tracks.map(t => t.artist.name)).size, item.artistCount);
    for (const track of tracks) {
      assert.equal(all.has(track.id), false);
      all.add(track.id);
      if (item.id === 'reels-picks') assert.ok(track.moods?.includes('Instagram Trends'));
      if (['music-video-premieres', 'just-added-iran'].includes(item.id)) assert.ok(release.newTrackIds.includes(track.id));
    }
  }
  assert.equal(all.size, winterTracks.length);
});

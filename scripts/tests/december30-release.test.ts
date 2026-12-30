import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCurrentVideoReleaseIndex, latestVideoArrivals, mergeCurrentVideoRelease } from '../../lib/current-video-release';
import { includeVideoArrivals } from '../../lib/release-updates';
import video from '../../lib/data/media-refresh-2026-12-30-vod.json';
import music from '../../lib/data/media-refresh-2026-12-30-music.json';
import type { VodCatalogIndex } from '../../lib/types';

test('new publisher pages appear once in search and arrivals, with only permanent page references', () => {
  const batch = latestVideoArrivals(Date.parse(video.observedAt));
  assert.equal(batch.observedAt, video.observedAt);
  const empty = { items: [], totalTitles: 0, sections: [], generatedAt: new Date(0).toISOString() } as unknown as VodCatalogIndex;
  const index = applyCurrentVideoReleaseIndex(applyCurrentVideoReleaseIndex(empty));
  const snapshot = includeVideoArrivals({
    generatedAt: new Date(0).toISOString(), sources: [], bootstrap: true, items: [],
    summary: { catalogTitles: 0, available: 0, comingSoon: 0, newEvents: 0, imdbCandidates: 0 },
  }, batch);
  const updates = includeVideoArrivals(snapshot, batch).items;
  assert.equal(updates.length, video.newTitleIds.length);
  for (const entry of video.items) {
    const item = mergeCurrentVideoRelease(null,entry.imdbCode);
    assert.ok(item);
    assert.match(item.sourcePageUrl || '', /^https:\/\/familymovie\.tr\/\?movie=[\w-]+$/);
    assert.equal(entry.links.length, 0);
    assert.ok(entry.publisherLinkCount > 0);
    assert.equal(updates.find(row => row.imdbCode === item.imdbCode)?.linksCount, entry.publisherLinkCount);
    assert.deepEqual(index.items.filter(row => row.imdbCode === item.imdbCode).map(row => row.fullLengthLinksCount), [entry.publisherLinkCount]);
  }
});

test('all added music records have a checked source and a distinct release ID', () => {
  assert.equal(new Set(music.newTrackIds).size, music.newTrackIds.length);
  const ids = new Set(music.tracks.map(track => track.id));
  assert.ok(music.newTrackIds.every(id => ids.has(id)));
  for (const track of music.tracks) {
    assert.ok(track.sources.length);
    assert.ok(track.sources.every(src => src.available && src.verification === 'headers-v1'));
  }
});

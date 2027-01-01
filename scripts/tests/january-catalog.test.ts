import { test } from "node:test";
import assert from "node:assert/strict";
import { latestVideoArrivals, mergeCurrentVideoRelease } from "../../lib/current-video-release";
import { enrichOldIranianCard, getClassicPlaybackSources } from "../../lib/old-iranian-media";
import type { VodCard } from "../../lib/types";
import music from "../../lib/data/media-refresh-2027-01-01-music.json";
import video from "../../lib/data/media-refresh-2027-01-01-vod.json";

test("January arrivals use permanent publisher pages without expired links", () => {
  const arrivals = latestVideoArrivals(Date.parse(video.observedAt));
  assert.deepEqual(arrivals.items.map(item => item.imdbCode), video.newTitleIds);
  for (const id of video.newTitleIds) {
    const item = mergeCurrentVideoRelease(null, id);
    assert.ok(item);
    assert.equal(item.links.length, 0);
    assert.match(item.sourcePageUrl || "", /^https:\/\/familymovie\.tr\/\?movie=[\w-]+$/);
  }
});

test("January music metadata has header checks and unique new IDs", () => {
  const ids = new Set(music.tracks.map(track => track.id));
  assert.equal(ids.size, music.tracks.length);
  assert.ok(music.newTrackIds.length && music.newTrackIds.every(id => ids.has(id)));
  assert.equal(new Set(music.newTrackIds).size, music.newTrackIds.length);
  for (const track of music.tracks) {
    assert.ok(track.sources.length);
    assert.ok(track.sources.every(source => source.available && source.verification === "headers-v1"));
  }
});

test("corrected Persian titles keep stable IDs and expose their new publisher references", () => {
  for (const [id, title] of [["old-iranian-1350059", "زن یک شبه"], ["old-iranian-1349044", "مردی از جنوب شهر"]]) {
    const card = enrichOldIranianCard({ id, linksCount: 0 } as VodCard);
    assert.equal(card.persianTitle, title);
    assert.equal(getClassicPlaybackSources(id)?.[0].title, title);
    assert.equal(card.fullLengthLinksCount, 1);
  }
});

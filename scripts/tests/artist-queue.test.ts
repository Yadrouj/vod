import assert from "node:assert/strict";
import test from "node:test";
import { artistLibrary, artistQueue, artistTrackMatches, artistTrackTitle } from "../../lib/artist-queue";
import type { MusicTrack, MusicSource } from "../../lib/music-types";

const artist = { slug: "moein", name: "معین", sourceUrl: "", aliases: ["Moien"] };
const stream = (url: string, overrides: Partial<MusicSource> = {}): MusicSource => ({
  kind: "stream", label: "Test", url, ...overrides,
});
const track = (id: string, ...sources: MusicSource[]): MusicTrack => ({
  id, title: id, persianTitle: "معین - " + id, artist, artists: [artist], sources,
  sourceUrl: "", coverUrl: null, description: null, publishedAt: null, category: "", kind: "track",
  folder: { root: "Music", year: null, month: null, day: null },
});

test("artist actions use available streams for the requested media type", () => {
  const mixed = track("mixed", stream("/audio.mp3"), stream("/clip.mp4?q=1"), stream("/offline.mp3", { available: false }));
  const entries = artistLibrary([
    mixed, track("archival", stream("/download.mp3", { playback: false })),
    track("dead", stream("/gone.mp3", { available: false })), track("missing", stream(" ")),
    track("video", stream("/clip.webm")), track("audio", stream("/audio.mp3")),
  ]);
  assert.deepEqual(entries.audio.map(row => row.id), ["mixed", "audio"]);
  assert.deepEqual(entries.video.map(row => row.id), ["mixed", "video"]);
  assert.deepEqual(entries.audio[0].sources.map(source => source.url), ["/audio.mp3"]);
  assert.deepEqual(entries.video[0].sources.map(source => source.url), ["/clip.mp4?q=1"]);
  assert.deepEqual(entries.unavailable.map(row => row.id), ["archival", "dead", "missing"]);
  assert.equal(mixed.sources.length, 3);
});

test("play and shuffle queue only the current matches and never mutate list order", () => {
  const tracks = ["آغوش", "آدمیت", "آغوش ۲", "آغوش ۳"].map(name => track(name, stream("/fixture.mp3")));
  const matched = artistTrackMatches(tracks, "آغوش");
  assert.deepEqual(artistQueue(matched, tracks[2]), [tracks[2], tracks[3], tracks[0]]);
  assert.deepEqual(artistQueue(matched, tracks[1]), []);
  assert.deepEqual(artistQueue(artistTrackMatches(tracks, "غایب"), undefined, true), []);
  const shuffled = artistQueue(matched, undefined, true);
  assert.equal(shuffled.length, 3);
  assert.deepEqual(new Set(shuffled), new Set(matched));
  assert.deepEqual(matched, [tracks[0], tracks[2], tracks[3]]);
  assert.deepEqual(artistTrackMatches(tracks, "moien"), tracks);
  assert.deepEqual(artistTrackMatches(tracks, "آدمیت"), [tracks[1]]);
  assert.equal(artistTrackTitle(tracks[0]), "آغوش");
  assert.equal(artistTrackTitle({ ...tracks[0], persianTitle: "بخش اول - بخش دوم" }), "بخش اول - بخش دوم");
});

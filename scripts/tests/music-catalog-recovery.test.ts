import { strict as assert } from "node:assert";
import test from "node:test";
import type { MusicIndex, MusicSource, MusicTrack } from "../../lib/music-types";
import { withCatalogRecovery } from "../../lib/music-catalog-recovery";

const artist = { name: "ناصر زینلی", slug: "ناصر-زینلی", sourceUrl: "" };
const source: MusicSource = {
  provider: "rozmusic", kind: "stream", label: "128kbps", url: "https://example.org/audio.mp3",
};
const local: MusicSource = {
  provider: "melodify", kind: "stream", label: "library", url: "/missing",
  basePath: "Nafas Naser Zeynali.mp3", available: false,
};
const original = {
  id: "melodify-990000000", kind: "track", title: "Nafas Naser Zeynali", persianTitle: "نفس",
  sources: [local], artist, artists: [artist], moods: ["rainy"],
} as MusicTrack;
const other = { name: "ناصر زینعلی", slug: "naser-zeynali", sourceUrl: "" };
const candidate: MusicTrack = { ...original, id: "alternate", artist: other, artists: [other],
  title: "Nafas", sources: [source], sourceUrl: "https://example.org/song" };
const catalog = (...tracks: MusicTrack[]) => ({ tracks }) as MusicIndex;
const recover = (track: MusicTrack, ...donors: MusicTrack[]) =>
  withCatalogRecovery(catalog(...donors), catalog(track)).tracks[0];

test("credited filename matches a reviewed bilingual credit without inventing a verification", () => {
  const found = recover(original, candidate);
  assert.deepEqual(found, { ...original, sources: [{ ...source, sourcePageUrl: candidate.sourceUrl }, local] });
  assert.equal(found.sources[0].checkedAt, undefined);
  assert.equal(found.sources[0].available, undefined);
  assert.equal(recover(found, candidate), found);
  assert.deepEqual(original.sources, [local]);
});

test("compilation credit requires full artist and title, retaining the provider page", () => {
  const group = { ...artist, slug: "various-artists", name: "Various Artists" };
  const compilation = { ...candidate, artist: group, artists: [group], title: "Naser Zeynali - Nafas",
    sources: [{ ...source, provider: "worldofmusic" as const, sourcePageUrl: "https://example.org/album" }] };
  assert.equal(recover(original, compilation).sources[0].sourcePageUrl, "https://example.org/album");
  for (const title of ["Nafas", "Other - Nafas", "Naser Zeynali - Nafas 2", "Naser Zeynali (feat. X) - Nafas"]) {
    assert.equal(recover(original, { ...compilation, title }), original);
  }
});

test("wrong editions, missing local identity, non-stream sources, and ambiguous donors are rejected", () => {
  for (const changes of [
    { title: "Nafas Remix" }, { persianTitle: "نفس (اجرای زنده)" }, { kind: "video" as const },
    { artists: [other, artist] }, { artist: { ...other, slug: "another-artist" } },
    ...[{ playback: false }, { available: false }, { kind: "download" as const },
      { url: "https://example.org/Nafas%20%28live%29.mp3" }, { url: "https://example.org/page" },
      { url: "https://example.org/preview.mp3" }, { provider: "sarvnema-hosted" as const },
    ].map(details => ({ sources: [{ ...source, ...details }] })),
  ]) assert.equal(recover(original, { ...candidate, ...changes }), original);
  assert.equal(recover(original, candidate, { ...candidate, id: "second" }), original);
  for (const changes of [
    { title: "NafasNaser Zeynali", sources: [{ ...local, basePath: "NafasNaser Zeynali.mp3" }] },
    { sources: [{ ...local, available: true }] }, { sources: [{ ...local, basePath: "different.mp3" }] },
  ]) {
    const track = { ...original, ...changes };
    assert.equal(recover(track, candidate), track);
  }
});

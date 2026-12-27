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

const edition: MusicTrack = {
  ...original, title: "Nafas Guitar Version Example Singer", persianTitle: "نفس (ورژن گیتار)",
  sources: [{ ...local, basePath: "Nafas Guitar Version Example Singer.mp3" }],
};
const providerFile = (file: string): MusicSource => ({
  ...source, provider: "remiixbaz", url: "https://example.org/" + encodeURIComponent(file) + ".mp3",
});
const guitar = providerFile("Example Singer - Nafas (Guitar Version) (Remiixbaz.com) (320)");
const alternate: MusicTrack = {
  ...candidate, artist, artists: [artist], title: "نفس", persianTitle: "نفس (گیتار ورژن)", sources: [guitar],
};

test("exact singer and filename keep only the matching edition of a multi-version track", () => {
  const otherMix = providerFile("Example Singer - Nafas (Piano Version)");
  const secondQuality = { ...providerFile("Example Singer - Nafas (Guitar Version) (128)"), provider: "rozmusic" as const };
  const found = recover(edition, { ...alternate, sources: [otherMix, guitar, secondQuality, guitar] });
  assert.deepEqual(found.sources, [
    { ...guitar, sourcePageUrl: candidate.sourceUrl },
    { ...secondQuality, sourcePageUrl: candidate.sourceUrl },
    ...edition.sources,
  ]);
  assert.equal(found.title, edition.title);
  assert.equal(recover(found, alternate), found);
});

test("filename evidence cannot replace another singer, edition, compilation, or unavailable file", () => {
  for (const changes of [
    { artist: other, artists: [other] }, { artists: [artist, other] }, { kind: "video" as const },
    { persianTitle: "نفس (اجرای زنده)" }, { title: "گیتار (برنامه دورهمی)" }, { title: "Collection" },
    ...["Example Singer - Nafas", "Other Singer - Nafas (Guitar Version)",
      "Example Singer - Nafas (Piano Version)", "Example Singer - Nafas (Guitar Version) (Remix)",
      "Example Singer - Nafas (Guitar Version) - Bonus",
    ].map(file => ({ sources: [providerFile(file)] })),
    ...[{ playback: false }, { available: false }, { kind: "download" as const },
      { provider: "worldofmusic" as const }, { url: guitar.url.replace("https", "http") },
    ].map(details => ({ sources: [{ ...guitar, ...details }] })),
  ]) assert.equal(recover(edition, { ...alternate, ...changes }), edition);
  assert.equal(recover(edition, alternate, { ...alternate, id: "duplicate" }), edition);
  const working = { ...edition, sources: [{ ...local, available: true }] };
  assert.equal(recover(working, alternate), working);
});

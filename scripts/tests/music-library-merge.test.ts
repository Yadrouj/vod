import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, utimes } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { compareLibraryArrivals, mergeMelodifyCatalog, selectLibraryArrivals } from "../../lib/music-library-merge";
import type { MusicArtist, MusicArtistIndex, MusicIndex, MusicLandingIndex, MusicTrack } from "../../lib/music-types";

const singer: MusicArtist = { slug: "rezaya", name: "رضایا", aliases: ["رضایا"], sourceUrl: "", coverUrl: null, trackIds: [], trackCount: 10, categories: ["آهنگ"] };
const empty: MusicIndex = { version: 1, source: "multi-source", updatedAt: "2026-01-01", scanned: { full: true, musicPages: 0, videoPages: 0 }, tracks: [], artists: [], categories: [] };
const track = (id: number, artist = { ...singer, slug: "رضایا" }): MusicTrack => ({
  id: `melodify-${id}`, kind: "track", title: `Song ${id}`, persianTitle: "ترانه", artist, artists: [artist],
  coverUrl: null, description: null, sourceUrl: "", publishedAt: null, addedAt: "2026-09-27", category: "پاپ", moods: ["Workout", "Chill"],
  folder: { root: "Music", year: null, month: null, day: null }, sources: [{ kind: "stream", provider: "melodify", basePath: `fixture-${id}.mp3`, url: `/api/music/library/melodify-${id}.mp3`, label: "320" }],
});

test("library arrivals break equal dates by numeric ID on shelves and in the archive", () => {
  const tracks = [track(10), track(2), { ...track(30), addedAt: "2026-09-28" }];
  const expected = ["melodify-30", "melodify-2", "melodify-10"];
  assert.deepEqual(selectLibraryArrivals(tracks, 3).map(item => item.id), expected);
  assert.deepEqual(tracks.slice().sort(compareLibraryArrivals).map(item => item.id), expected);
});

test("existing singer profile gets every local song, tag, count and alias without duplicate artists", () => {
  const base: MusicArtistIndex = { ...empty, scope: "artist", artists: [singer], artistTrackIds: { rezaya: ["old"] } };
  const library = { ...empty, updatedAt: "2026-09-27", tracks: [track(1), track(2)] };
  const result = mergeMelodifyCatalog(base, library);
  assert.equal(result.artists.length, 1);
  assert.equal(result.artists[0].trackCount, 12);
  assert.ok(result.artists[0].categories.includes("Workout"));
  assert.equal(result.categoryCounts?.["پاپ"], 2);
  assert.equal(result.categoryCounts?.Workout, 2);
  assert.equal(result.categoryCounts?.Chill, 2);
  assert.deepEqual(result.artistTrackIds.rezaya, ["old", "melodify-1", "melodify-2"]);
  assert.equal(result.tracks[0].artist.slug, "rezaya");
  assert.deepEqual(base.artists[0], singer, "Must not mutate the cached base catalog");
  assert.deepEqual(mergeMelodifyCatalog(result, library), result, "Merging twice cannot duplicate songs or counts");
});

test("compact homepage includes a bounded selection but correct complete archive counts", () => {
  const base: MusicLandingIndex = { ...empty, scope: "landing", archiveStats: { tracks: 100, artists: 25, videos: 9 } };
  const library = { ...empty, tracks: Array.from({ length: 100 }, (_, id) => track(id)), libraryExistingArtistSlugs: ["رضایا"] };
  const result = mergeMelodifyCatalog(base, library);
  assert.equal(result.tracks.length, 48);
  assert.equal(result.archiveStats.tracks, 200);
  assert.equal(result.archiveStats.artists, 25);
  assert.ok(result.categories.includes("Chill"));
  assert.equal(result.categoryCounts?.["پاپ"], 100);
  assert.equal(result.categoryCounts?.Workout, 100);
  assert.equal(result.artists[0].trackIds.length, 100);
  assert.equal(mergeMelodifyCatalog({ ...base, scope: "home" }, library).tracks.length, 24);
});

test("tag categories stay visible on the landing index while all tagged songs stay available to singer profiles", () => {
  const base: MusicLandingIndex = {
    ...empty,
    scope: "landing",
    archiveStats: { tracks: 12, artists: 2, videos: 0 },
    artists: [singer],
    categories: ["آهنگ"],
    categoryCounts: { "آهنگ": 12 },
  };
  const library = {
    ...empty,
    tracks: [track(1, singer), track(2, singer)],
    categories: ["پاپ", "Workout", "Chill"],
    categoryCounts: { "پاپ": 2, Workout: 2, Chill: 2 },
    libraryExistingArtistSlugs: ["rezaya"],
  };
  const result = mergeMelodifyCatalog(base, library);
  assert.deepEqual(result.libraryCategoryCounts, { "پاپ": 2, Workout: 2, Chill: 2 });
  assert.ok(result.categories.includes("Workout"));
  assert.equal(result.categoryCounts?.Workout, 2);
  assert.equal(result.artists[0].categories.includes("Workout"), true);
  assert.equal(result.artists[0].trackCount, 12);
});

test("a compact artist selection cannot merge canonical singers who share a display name", () => {
  const base = { ...empty, artists: [{ ...singer, slug: "another-rezaya" }] };
  const library = { ...empty, tracks: [track(1, singer)], libraryExistingArtistSlugs: ["rezaya"] };
  const result = mergeMelodifyCatalog(base, library);
  assert.equal(result.artists.length, 2);
  assert.equal(result.tracks[0].artist.slug, "rezaya");
  assert.equal(result.artists.find(a => a.slug === "another-rezaya")?.trackCount, 10);
});

test("a library-only update invalidates full, landing, home and singer caches", async t => {
  const cwd = process.cwd();
  const root = await mkdtemp(path.join(os.tmpdir(), "sarvnema-music-cache-"));
  const previous = process.env.MELODIFY_LIBRARY_DIR;
  process.env.MELODIFY_LIBRARY_DIR = root;
  t.after(() => {
    if (previous === undefined) delete process.env.MELODIFY_LIBRARY_DIR;
    else process.env.MELODIFY_LIBRARY_DIR = previous;
  });
  for (const id of [1, 2]) await writeFile(path.join(root, `fixture-${id}.mp3`), "fixture");
  const folder = path.join(root, "public/data");
  await mkdir(folder, { recursive: true });
  const files = {
    "music-index.json": empty,
    "music-landing.json": { ...empty, scope: "landing" },
    "music-home.json": { ...empty, scope: "home" },
    "music-artists.json": { ...empty, scope: "artist", artistTrackIds: {} },
    "melodify-library.json": { ...empty, tracks: [track(1)] },
  };
  for (const [file, data] of Object.entries(files)) await writeFile(path.join(folder, file), JSON.stringify(data));
  process.chdir(root);
  t.after(async () => { process.chdir(cwd); t.mock.restoreAll(); await rm(root, { recursive: true, force: true }); });
  const { loadMusicIndex, loadMusicLandingIndex, loadMusicHomeIndex, loadMusicArtistIndex } = await import("../../lib/music");
  const loaders = [loadMusicIndex, loadMusicLandingIndex, loadMusicHomeIndex, loadMusicArtistIndex];
  // Shipped publisher bundles legitimately coexist with the temporary library.
  // Check the fixture's IDs and count delta, not the entire editorial catalog.
  const snapshots = await Promise.all(loaders.map(load => load()));
  for (const snapshot of snapshots) {
    assert.ok(snapshot.tracks.some(item => item.id === 'melodify-1'));
    assert.ok(!snapshot.tracks.some(item => item.id === 'melodify-2'));
  }
  const latest = Math.max(...snapshots.map(snapshot => Date.parse(snapshot.updatedAt)));
  const updated = { ...empty, updatedAt: new Date(latest + 86_400_000).toISOString(), tracks: [track(1), track(2)] };
  const file = path.join(folder, "melodify-library.json");
  await writeFile(file, JSON.stringify(updated));
  let now = Date.now() + 31_000;
  await utimes(file, new Date(now), new Date(now));
  t.mock.method(Date, "now", () => now);
  for (const [position, load] of loaders.entries()) {
    const result = await load();
    assert.equal(result.tracks.length, snapshots[position].tracks.length + 1);
    assert.equal(result.tracks.filter(item => item.id === 'melodify-1').length, 1);
    assert.equal(result.tracks.filter(item => item.id === 'melodify-2').length, 1);
    assert.equal(result.updatedAt, updated.updatedAt);
  }
  // The scrapers publish compact and full files separately. A failed read
  // must not replace a good snapshot, poison later requests or block recovery.
  const beforeFailure = await Promise.all(loaders.map(load => load()));
  now += 31_000;
  for (const [position, load] of loaders.entries()) {
    const target = path.join(folder, Object.keys(files)[position]);
    await writeFile(target, "{");
    await utimes(target, new Date(now), new Date(now));
    const readers = await Promise.all([load(), load()]);
    assert.ok(readers.every(index => index === beforeFailure[position]));
    assert.equal(await load(), beforeFailure[position]);
    await writeFile(target, JSON.stringify(Object.values(files)[position]));
    await utimes(target, new Date(now), new Date(now));
  }
  now += 31_000;
  for (const [position, load] of loaders.entries()) {
    const recovered = await load();
    assert.notEqual(recovered, beforeFailure[position], "failed revision must be retried even if mtime stays the same");
    assert.ok(recovered.tracks.some(item => item.id === "melodify-2"));
  }
});

import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { MusicIndex, MusicTrack } from "../../lib/music-types";

const artist = { name: "Ebi", slug: "ebi", sourceUrl: "" };
const track = (id: string, title: string): MusicTrack => ({
  id, title, persianTitle: title, kind: "track", artist, artists: [artist],
  coverUrl: null, description: null, sourceUrl: "", category: "", publishedAt: null,
  folder: { root: "Music", year: null, month: null, day: null },
  sources: [{ provider: "melodify", kind: "stream", basePath: title + ".mp3", available: true,
    label: "Melodify · 320 kbps", quality: "320", url: "https://sarvnema.ir/api/music/library/" + id + ".mp3" }],
});

test("exact library ranges bypass the full catalogue and inventory upgrades preserve unrelated metadata", async t => {
  const cwd = process.cwd(), previous = process.env.MELODIFY_LIBRARY_DIR;
  const root = await mkdtemp(path.join(os.tmpdir(), "sarvnema-library-route-"));
  t.after(async () => {
    process.chdir(cwd);
    if (previous === undefined) delete process.env.MELODIFY_LIBRARY_DIR;
    else process.env.MELODIFY_LIBRARY_DIR = previous;
    await rm(root, { recursive: true, force: true });
  });
  const folder = path.join(root, "library"), data = path.join(root, "public", "data");
  await mkdir(data, { recursive: true });
  await mkdir(path.join(folder, "128k"), { recursive: true });
  const song = track("melodify-2326", "Sadegi Ebi"), reviewed = track("melodify-67", "Reviewed");
  song.idAliases = ["melodify-999"];
  const catalog: MusicIndex = {
    version: 1, source: "multi-source", updatedAt: "", artists: [], categories: [],
    scanned: { musicPages: 0, videoPages: 0, full: true }, tracks: [song, reviewed],
  };
  await writeFile(path.join(data, "melodify-library.json"), JSON.stringify(catalog));
  const name = song.sources[0].basePath!, original = path.join(folder, name), copy = path.join(folder, "128k", name);
  const bytes = Buffer.alloc(3072, 65);
  bytes.fill(66, 2048);
  await writeFile(copy, bytes);
  process.chdir(root);
  process.env.MELODIFY_LIBRARY_DIR = folder;
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", () => assert.fail("library requests must not fetch external media"));
  const library = await import("../../app/api/music/library/[id]/route");
  const media = await import("../../app/api/music/media/route");
  const { loadMusicIndex, loadMusicArtistIndex, findMusicTrack, searchMusic, relatedMusic, musicForArtistIndex } = await import("../../lib/music");
  const direct = (id: string, range = "", head = false) => (head ? library.HEAD : library.GET)(
    new Request(song.sources[0].url, { method: head ? "HEAD" : "GET", headers: range ? { Range: range } : {} }),
    { params: Promise.resolve({ id: id + ".mp3" }) },
  );
  const download = (id: string, url: string) => "https://sarvnema.ir/api/music/media?" +
    new URLSearchParams({ id, url, download: "1" });

  // Neither full index exists yet. The local routes must use the small import.
  const suffix = await direct(song.id, "bytes=-1024");
  assert.equal(suffix.status, 206);
  assert.equal(suffix.headers.get("content-range"), "bytes 2048-3071/3072");
  assert.deepEqual(Buffer.from(await suffix.arrayBuffer()), bytes.subarray(2048));
  const large = await direct(song.id, "bytes=-4096");
  assert.equal(large.status, 206);
  assert.equal(large.headers.get("content-range"), "bytes 0-3071/3072");
  assert.deepEqual(Buffer.from(await large.arrayBuffer()), bytes);
  for (const range of ["bytes=-0", "bytes=-", "bytes=3-2", "bytes=3072-", "bytes=0-1,4-5"]) {
    const invalid = await direct(song.id, range);
    assert.equal(invalid.status, 416);
    assert.equal(invalid.headers.get("content-range"), "bytes */3072");
  }
  const head = await direct(song.id, "bytes=3070-", true);
  assert.equal(head.status, 206);
  assert.equal(head.headers.get("content-length"), "2");
  assert.equal(head.body, null);
  const url = download(song.id, song.sources[0].url);
  const relay = await media.GET(new Request(url, { headers: { Range: "bytes=-8" } }));
  assert.equal(relay.status, 206);
  assert.match(relay.headers.get("content-disposition")!, /^attachment/);
  assert.equal(await relay.text(), "BBBBBBBB");
  const probe = await media.HEAD(new Request(url, { method: "HEAD" }));
  assert.equal(probe.status, 200);
  assert.equal(probe.headers.get("content-length"), "3072");
  assert.equal(probe.body, null);
  assert.equal((await direct("melodify-999")).status, 404);
  assert.equal((await direct("../melodify-2326")).status, 404);
  assert.equal((await media.GET(new Request(download(reviewed.id, song.sources[0].url)))).status, 404);
  assert.equal((await direct(reviewed.id)).status, 307);

  const unrelated = { ...track("unrelated", "Unrelated"), sources: [] };
  const alternate = { ...track("alternate", "Sadegi"), sourceUrl: "https://example.org/song", sources: [{
    provider: "rozmusic", label: "Test", kind: "stream", url: "https://example.org/fixture.mp3",
  }] };
  const base = { ...catalog, tracks: [unrelated, alternate] };
  await writeFile(path.join(data, "music-index.json"), JSON.stringify(base));
  await writeFile(path.join(data, "music-artists.json"), JSON.stringify({ ...base, scope: "artist", artistTrackIds: {} }));
  const checkIndexes = (index: MusicIndex, quality: string) => {
    const search = searchMusic(index, "Sadegi");
    const related = relatedMusic(index, unrelated);
    for (const results of [search, related]) {
      assert.equal(results.find(item => item.id === song.id)!.sources[0].quality, quality);
    }
  };
  const initial = await Promise.all([loadMusicIndex(), loadMusicArtistIndex()]);
  checkIndexes(initial[0], "128");
  assert.equal(musicForArtistIndex(initial[1], artist.slug).find(item => item.id === song.id)!.sources[0].quality, "128");
  for (const index of initial) {
    const source = findMusicTrack(index, song.id)!.sources[0];
    assert.equal(source.quality, "128");
    assert.equal(source.label, "Melodify · 128 kbps");
    assert.equal(source.available, true);
    assert.notEqual(findMusicTrack(index, reviewed.id)!.sources[0].provider, "melodify");
  }

  await writeFile(original, "original");
  await writeFile(path.join(folder, reviewed.sources[0].basePath!), "recovered");
  assert.equal(await (await direct(song.id)).text(), "original");
  assert.equal(await (await direct(reviewed.id)).text(), "recovered");
  assert.equal(await loadMusicIndex(), initial[0]);
  now += 31_000;
  const upgraded = await Promise.all([loadMusicIndex(), loadMusicArtistIndex()]);
  checkIndexes(upgraded[0], "320");
  checkIndexes(initial[0], "128");
  assert.equal(musicForArtistIndex(upgraded[1], artist.slug).find(item => item.id === song.id)!.sources[0].quality, "320");
  for (const [i, index] of upgraded.entries()) {
    assert.notEqual(index, initial[i]);
    assert.equal(index.artists, initial[i].artists);
    assert.equal(index.tracks.find(item => item.id === unrelated.id), initial[i].tracks.find(item => item.id === unrelated.id));
    assert.equal(findMusicTrack(index, song.id)!.sources[0].quality, "320");
    assert.equal(findMusicTrack(initial[i], song.id)!.sources[0].quality, "128");
    assert.equal(findMusicTrack(index, reviewed.id)!.sources[0].provider, "melodify");
  }
  await rm(original);
  await rm(path.join(folder, reviewed.sources[0].basePath!));
  assert.equal(await (await direct(song.id, "bytes=-1")).text(), "B");
  now += 31_000;
  const downgraded = await loadMusicIndex();
  checkIndexes(downgraded, "128");
  assert.equal(findMusicTrack(downgraded, song.id)!.sources[0].quality, "128");
  assert.notEqual(findMusicTrack(downgraded, reviewed.id)!.sources[0].provider, "melodify");
  await rm(copy);
  const redirect = await media.GET(new Request(url));
  assert.equal(redirect.status, 307);
  const fallback = new URL(redirect.headers.get("location")!, url);
  assert.equal(fallback.searchParams.get("url"), alternate.sources[0].url);
  assert.equal(fallback.searchParams.get("download"), "1");
  now += 31_000;
  assert.equal(findMusicTrack(await loadMusicIndex(), song.id)!.sources[0].provider, "rozmusic");

  // Use a junction on Windows so this test does not require developer mode.
  await rm(path.join(folder, "128k"), { recursive: true, force: true });
  await writeFile(path.join(data, name), "outside");
  await symlink(data, path.join(folder, "128k"), process.platform === "win32" ? "junction" : "dir");
  if (process.platform !== "win32") await symlink(path.join(data, name), original);
  assert.equal((await direct(song.id)).status, 307);
  now += 31_000;
  assert.equal(findMusicTrack(await loadMusicIndex(), song.id)!.sources[0].provider, "rozmusic");
});

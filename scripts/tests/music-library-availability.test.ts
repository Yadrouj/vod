import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { availableMusicLibrary, localMusicPath } from "../../lib/music-library-availability";
import { hasMusicPlayback, musicRecoveryLinks } from "../../lib/music-availability";
import { missingLibraryResponse, streamMelodifyFile } from "../../lib/melodify-library";
import { selectLibraryArrivals, withRecoveredMusicSources } from "../../lib/music-library-merge";
import type { MusicIndex, MusicTrack } from "../../lib/music-types";

const artist = { name: "ابی", slug: "ebi", sourceUrl: "" };
const song: MusicTrack = {
  id: "melodify-2326", title: "Sadegi Ebi", persianTitle: "سادگی", artist, artists: [artist], kind:"track",
  coverUrl:null, description:null, sourceUrl:"", category:"", publishedAt:null,
  folder:{ root:"Music", year:null, month:null, day:null },
  sources:[{ kind:"stream", label:"archive", provider:"melodify", url:"/api/music/library/melodify-2326.mp3", basePath:"Sadegi Ebi.mp3", available:true }],
};
const base: MusicIndex = {
  version:1, source:"multi-source", updatedAt:"", artists:[], categories:[],
  scanned:{ musicPages:0, videoPages:0, full:true }, tracks:[song],
};

test("missing, empty and restored local files update availability without changing the export", async t => {
  const previous = process.env.MELODIFY_LIBRARY_DIR;
  const root = await mkdtemp(path.join(os.tmpdir(), "sarvnema-music-inventory-"));
  t.after(async () => {
    if (previous === undefined) delete process.env.MELODIFY_LIBRARY_DIR;
    else process.env.MELODIFY_LIBRARY_DIR = previous;
    await rm(root, {recursive:true,force:true});
  });
  delete process.env.MELODIFY_LIBRARY_DIR;
  assert.equal(hasMusicPlayback((await availableMusicLibrary(base, 1)).tracks[0]), false);
  process.env.MELODIFY_LIBRARY_DIR = root;
  const filename = path.join(root, song.sources[0].basePath!);
  const absent = await availableMusicLibrary(base, 2);
  assert.deepEqual(selectLibraryArrivals(absent.tracks, 10), []);
  assert.equal(song.sources[0].available, true);
  await writeFile(filename, "");
  assert.equal(await availableMusicLibrary(base, 31000), absent);
  const req = new Request("https://example.org", { headers: {Range:"bytes=1-2"} });
  assert.equal(await streamMelodifyFile(req, song, song.sources[0]), null);
  await writeFile(filename, "fixture");
  const [first, second] = await Promise.all([availableMusicLibrary(base, 62000), availableMusicLibrary(base, 62000)]);
  assert.equal(first, second);
  assert.ok(hasMusicPlayback(first.tracks[0]));
  assert.equal(await availableMusicLibrary(base, 93000), first);
  const response = await streamMelodifyFile(req, song, song.sources[0]);
  assert.equal(response?.status, 206);
  assert.equal(await response.text(), "ix");
  await rm(filename);
  assert.equal(hasMusicPlayback((await availableMusicLibrary(base, 124000)).tracks[0]), false);
  for (const name of ["../song.mp3","folder/song.mp3","file.zip","foo\\bar.mp3"]) {
    assert.equal(localMusicPath(root, {...song.sources[0], basePath:name}), undefined);
  }
});

test("legacy links redirect only to a usable same-track alternate and never fetch remote audio", () => {
  const missing = { ...song, sources:[{ ...song.sources[0], available:false }] };
  assert.equal(missingLibraryResponse(missing).status, 503);
  const recovered = withRecoveredMusicSources({ ...missing, id:"melodify-67" });
  assert.ok(hasMusicPlayback(recovered));
  assert.equal(selectLibraryArrivals([recovered], 1)[0].id, recovered.id);
  const response = missingLibraryResponse(recovered, true);
  assert.equal(response.status, 307);
  const redirect = new URL(response.headers.get("location")!, "https://example.org");
  assert.equal(redirect.pathname, "/api/music/media");
  assert.equal(redirect.searchParams.get("id"), recovered.id);
  assert.equal(redirect.searchParams.get("url"), recovered.sources[0].url);
  assert.equal(redirect.searchParams.get("download"), "1");
});

test("Sadegi offers the exact artist release and a prefilled request, while unrelated songs receive a search", () => {
  const links = musicRecoveryLinks(song);
  assert.equal(links.listen, "https://music.apple.com/us/song/1773270938");
  assert.equal(new URL(links.request, "https://example.org").searchParams.get("q"), "ابی سادگی");
  assert.equal(musicRecoveryLinks({ ...song, id:"other" }).exact, false);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  indianArtwork, indianMusic, indianMusicHref, indianMusicSources, indianSourceHref, indianTrackId, isIndianMusicSource, searchIndianMusic,
} from "../../lib/indian-music";
import { indianCatalog, includeIndianLibrary, indianQuickSuggestions } from "../../lib/indian-catalog";
import { availableMusicLibrary } from "../../lib/music-library-availability";
import { hasMusicPlayback } from "../../lib/music-availability";
import { includeIndianSuggestions, musicSuggestionReader, projectMusic } from "../../lib/music-suggest";
import { access, mkdtemp, writeFile, rm, rmdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test("Indian music covers all three publisher collections and preserves existing catalog links", () => {
  assert.equal(new Set(indianMusic.map(track => track.title)).size, indianMusic.length);
  assert.ok(indianMusic.length >= 30);
  assert.deepEqual(Object.keys(indianMusicSources), ["upmusics", "musics-fa", "sevilmusics"]);
  for (const id of Object.keys(indianMusicSources)) {
    assert.ok(isIndianMusicSource(id));
    if (isIndianMusicSource(id)) assert.ok(searchIndianMusic("", id).length >= 10);
  }
  assert.ok(indianMusic.some(track => track.title === "Jai Ho" && indianMusicHref(track) === "/music/worldofmusic-69835?play=1"));
  assert.equal(indianMusic.filter(track => track.catalog).length, 11);
  assert.equal(isIndianMusicSource("__proto__"), false);
});

test("source search resolves titles and artists with deduplicated provider references", () => {
  for (const query of ["Tum Hi Ho", "توم هی هو", "तुम ही हो"]) {
    assert.deepEqual(searchIndianMusic(query).map(track => track.title), ["Tum Hi Ho"]);
  }
  assert.ok(searchIndianMusic("آرجیت سینگ").length >= 4);
  assert.deepEqual(searchIndianMusic("Jalebi Baby", "upmusics"), []);
  assert.equal(searchIndianMusic("Jalebi Baby", "sevilmusics")[0].title, "Jalebi Baby");
  assert.equal(searchIndianMusic("آهنگ هندی").length, indianMusic.length);
  assert.equal(searchIndianMusic("unrelated search").length, 0);
  assert.equal(searchIndianMusic("!!!").length, 0);
  assert.deepEqual(searchIndianMusic("Kala Chashma")[0].sources, ["upmusics", "musics-fa", "sevilmusics"]);
});

test("publisher results reference only the three collection pages and never expose audio file URLs", () => {
  for (const track of indianMusic) {
    const href = indianMusicHref(track);
    assert.ok(track.title.trim() && track.persianTitle.trim());
    if (track.catalog) {
      assert.match(href, /^\/music\/[a-z0-9-]+\?play=1$/);
    } else {
      assert.equal(href, "/music/" + indianTrackId(track));
      assert.ok(track.sources.length);
    }
    for (const source of track.sources) {
      const expected = new URL(indianMusicSources[source].url);
      const actual = new URL(indianSourceHref(track, source));
      assert.equal(actual.origin, expected.origin);
      assert.equal(actual.pathname, expected.pathname);
      assert.match(actual.hash, /^#:~:text=/);
      assert.doesNotMatch(actual.pathname, /\.(mp3|wav|flac|m4a|aac|ogg)$/i);
    }
  }
});

test("all 34 cover files exist and the new entries have source credits in the normal suggestion index", async () => {
  for (const track of indianMusic) {
    const artwork = indianArtwork(track);
    assert.ok(artwork);
    await access(path.join("public", artwork.path));
  }
  assert.equal(indianCatalog.tracks.length, 30);
  const empty = { ...indianCatalog, tracks: [], artists: [] };
  const combined = includeIndianLibrary(empty);
  assert.equal(combined.tracks.length, 30);
  const projected = includeIndianSuggestions(projectMusic(empty, "test"));
  const find = musicSuggestionReader(projected);
  for (const query of ["Tum Hi Ho", "توم هی هو", "तुम ही हो"]) {
    assert.ok(find(query, 10, true).items.some(item => item.imdbCode === "indian-tum-hi-ho"));
    assert.ok(indianQuickSuggestions(query, 10, true)?.items.some(item => item.imdbCode === "indian-tum-hi-ho"));
  }
});

test("Indian entries enable the existing library player only when their exact local file is present", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "sarvnema-indian-"));
  const previous = process.env.MELODIFY_LIBRARY_DIR;
  process.env.MELODIFY_LIBRARY_DIR = root;
  try {
    const before = await availableMusicLibrary(indianCatalog, 10_000);
    assert.ok(before.tracks.every(track => !hasMusicPlayback(track)));
    await writeFile(path.join(root, "indian-tum-hi-ho.mp3"), Buffer.from("fixture-only"));
    const after = await availableMusicLibrary(indianCatalog, 45_000);
    assert.deepEqual(after.tracks.filter(hasMusicPlayback).map(track => track.id), ["indian-tum-hi-ho"]);
    assert.equal(after.tracks[0].sourcePages?.length, 2);
  } finally {
    if (previous === undefined) delete process.env.MELODIFY_LIBRARY_DIR;
    else process.env.MELODIFY_LIBRARY_DIR = previous;
    await rm(path.join(root, "indian-tum-hi-ho.mp3"), { force: true });
    await rmdir(root);
  }
});

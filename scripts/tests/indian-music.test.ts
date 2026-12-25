import assert from "node:assert/strict";
import test from "node:test";
import {
  indianMusic, indianMusicHref, indianMusicSources, indianSourceHref, isIndianMusicSource, searchIndianMusic,
} from "../../lib/indian-music";

test("Indian music covers all three publisher collections and preserves existing catalog links", () => {
  assert.equal(new Set(indianMusic.map(track => track.title)).size, indianMusic.length);
  assert.ok(indianMusic.length >= 30);
  assert.deepEqual(Object.keys(indianMusicSources), ["upmusics", "musics-fa", "sevilmusics"]);
  for (const id of Object.keys(indianMusicSources)) {
    assert.ok(isIndianMusicSource(id));
    if (isIndianMusicSource(id)) assert.ok(searchIndianMusic("", id).length >= 10);
  }
  assert.ok(indianMusic.some(track => track.title === "Jai Ho" && indianMusicHref(track) === "/music/worldofmusic-69835?play=1"));
  assert.equal(indianMusic.filter(track => track.catalog).length, 4);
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
      assert.match(href, /^\/music\?indian=1&q=/);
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

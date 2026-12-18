import test from "node:test";
import assert from "node:assert/strict";
import { instagramProfile, isYaldaSeason, nextYaldaTransition, YALDA_END, YALDA_START } from "../../lib/yalda";
import { yaldaPlaylist, yaldaTracks } from "../../lib/yalda-playlist";
import { resolveMoodPlaylistTracks } from "../../lib/mood-playlists";

test("Yalda follows Tehran midnight and switches off without redeploying", () => {
  assert.equal(isYaldaSeason(Date.parse("2026-12-17T20:29:59Z"),""), false);
  assert.equal(isYaldaSeason(Date.parse("2026-12-17T20:30:00Z"),""), true);
  assert.equal(isYaldaSeason(Date.parse("2026-12-22T20:29:59Z"),""), true);
  assert.equal(isYaldaSeason(Date.parse("2026-12-22T20:30:00Z"),""), false);
  assert.equal(isYaldaSeason(0,"always"), true);
  assert.equal(isYaldaSeason(Date.parse("2026-12-20T00:00:00Z"),"off"), false);
  assert.equal(nextYaldaTransition(YALDA_START - 1, ""), YALDA_START);
  assert.equal(nextYaldaTransition(YALDA_START, ""), YALDA_END);
  assert.equal(nextYaldaTransition(YALDA_END, ""), null);
  assert.equal(nextYaldaTransition(YALDA_END - 1, "always"), null);
});

test("the playlist resolves at least 50 distinct Yalda recordings to playable audio", async () => {
  const tracks = await resolveMoodPlaylistTracks(yaldaPlaylist, yaldaPlaylist.trackIds);
  assert.equal(tracks.length, yaldaTracks.length);
  assert.ok(tracks.length >= 50);
  assert.equal(new Set(tracks.map(track => track.id)).size, tracks.length);
  assert.equal(new Set(tracks.map(track => track.sources[0].url)).size, tracks.length);
  assert.ok(tracks.every(track => /yalda|chelleh|یلدا|چله/i.test(track.title + ' ' + track.persianTitle)));
  assert.ok(tracks.filter(track => /ریمیکس|پادکست/i.test(track.persianTitle + ' ' + track.title)).length >= 5);
});

test("configured Instagram links resolve to an Instagram profile only", () => {
  assert.equal(instagramProfile("@sarvnema.ir"),"https://www.instagram.com/sarvnema.ir/");
  assert.equal(instagramProfile("https://instagram.com/sarvnema.ir/"),"https://www.instagram.com/sarvnema.ir/");
  assert.equal(instagramProfile("https://instagram.com.evil.test/sarvnema"),null);
  assert.equal(instagramProfile(""),null);
});

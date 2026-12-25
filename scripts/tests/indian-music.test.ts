import assert from "node:assert/strict";
import test from "node:test";
import { indiaChart, indianMusic } from "../../lib/indian-music";

test("Indian chart picks stay distinct from editorial classics", () => {
  assert.equal(new Set(indianMusic.map(track => track.href)).size, indianMusic.length);
  assert.equal(new Set(indianMusic.map(track => track.title)).size, indianMusic.length);
  assert.ok(indianMusic.filter(track => track.kind === "chart").length >= 5);
  assert.ok(indianMusic.filter(track => track.kind === "classic").length >= 5);
  assert.equal(new URL(indiaChart.source).pathname, "/api/v2/in/music/most-played/50/songs.json");
  assert.match(indiaChart.date, /^\d{4}-\d{2}-\d{2}$/);
});

test("each song opens a SarvNema player or a specific official Indian song page", () => {
  assert.ok(indianMusic.some(track => track.title === "Jai Ho" && track.href === "/music/worldofmusic-69835?play=1"));
  for (const { title, artist, href } of indianMusic) {
    assert.ok(title.trim() && artist.trim());
    if (href.startsWith("/")) {
      assert.match(href, /^\/music\/[a-z0-9-]+\?play=1$/);
    } else {
      assert.match(href, /^https:\/\/music\.apple\.com\/in\/(?:song\/\d+|album\/[a-z0-9-]+\/\d+\?i=\d+)$/);
    }
  }
});

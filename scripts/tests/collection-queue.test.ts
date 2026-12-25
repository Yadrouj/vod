import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../../app/api/music/collections/[id]/route";
import { musicPlaylistKind, playlistSummary } from "../../components/music-playlist-groups";
import { winterCollections } from "../../lib/winter-music";

function queue(id: string) {
  return GET(new Request("http://localhost/api/music/collections/" + id), { params: Promise.resolve({ id }) });
}

test("the six editorial queues play in catalogue order with the correct media type", async () => {
  assert.equal(winterCollections.length, 6);
  assert.ok(winterCollections.some(item => item.id === "music-video-premieres"));
  for (const playlist of winterCollections) {
    const response = await queue(playlist.id);
    assert.equal(response.status, 200);
    const { tracks } = await response.json() as { tracks: { id: string; kind: string }[] };
    assert.deepEqual(tracks.map(track => track.id), playlist.trackIds);
    assert.ok(tracks.every(track => track.kind === (playlist.id === "music-video-premieres" ? "video" : "track")));
    const summary = playlistSummary(playlist);
    assert.equal(musicPlaylistKind(summary), "winter");
    assert.equal(summary.trackCount, tracks.length);
    assert.ok(!("trackIds" in summary));
    assert.ok(summary.covers.length <= 4);
  }
});

test("an unknown queue never falls back to an unrelated collection", async () => {
  assert.equal((await queue("unknown")).status, 404);
});

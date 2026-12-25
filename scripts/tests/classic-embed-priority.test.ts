import assert from "node:assert/strict";
import test from "node:test";
import { applyClassicSource } from "../../lib/classic-sources";
import { playableLinks } from "../../lib/link-labels";
import { validPublisherPlayer } from "../../lib/publisher-player";
import { bestDownloadLink, titleDownloadLinks } from "../../lib/title-presentation";
import type { VodItem, VodLink } from "../../lib/types";

const stale: VodLink = {
  url: "https://dls2.example.org/DonyayeSerial/movie4/1978/tt0077296/SoftSub/Caravans.1978.480p.mkv",
  sourceProvider: "donyayeserial", quality: "480p", release: "BluRay",
  size: null, label: "480p BluRay", group: "SoftSub",
};
const film: VodItem = {
  id: "tt0077296", imdbCode: "tt0077296", title: "Caravans", year: 1978,
  type: "movie", imdbRating: null, imdbVotes: null, imdbUrl: null,
  groups: [stale.group], qualities: ["480p"], links: [stale],
};

test("Caravans uses its reviewed embed instead of advertising the stale file on Watch and title pages", () => {
  const item = applyClassicSource(film);
  const player = validPublisherPlayer(item.publisherPlayer);
  assert.equal(player?.provider, "archive");
  assert.equal(player?.sourceUrl, item.publisherSourceUrl);
  assert.deepEqual(playableLinks(item.links, { includeAlternateFiles: true }), []);
  assert.deepEqual(titleDownloadLinks(item.links), []);
  assert.equal(bestDownloadLink(item.links), null);
  assert.deepEqual(item.qualities, []);
  assert.deepEqual(item.groups, []);
  assert.deepEqual(film.links, [stale]);
});

test("a subsequent successful source check restores the regional file and does not displace independent files", () => {
  const checked = Date.parse(applyClassicSource(film).publisherPlayer!.checkedAt);
  const old = { ...stale, verifiedAt: new Date(checked - 1000).toISOString() };
  const restored = { ...stale, verifiedAt: new Date(checked + 1000).toISOString() };
  const alternate = { ...stale, url: "https://example.org/reissue.mp4", sourceProvider: "other", quality: "720p" };
  const item = applyClassicSource({ ...film, links: [old, alternate] });
  assert.deepEqual(item.links, [alternate]);
  assert.deepEqual(item.qualities, ["720p"]);
  assert.deepEqual(applyClassicSource({ ...film, links: [restored, alternate] }).links, [restored, alternate]);
});

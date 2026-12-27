import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { VodLink } from "../../lib/types";
import { failedPlaybackSources, notePlaybackResult, savedPlayback, watchSourceSelection } from "../../lib/player-source-memory";
import { nextPlaybackRecovery, preferredPlaybackIndex, verifiedSubtitleReplacement } from "../../lib/playback-help";

const original: VodLink = {
  url: "https://dls4.varzeshha3-uploader.top/DonyayeSerial/movies/2016/tt3707104/SoftSub/Mine.2016.720p.BluRay.SoftSub.ShAaNiG.DonyayeSerial.mkv",
  group: "SoftSub", sourceProvider: "donyayeserial", quality: "720p", size: null, release: "BluRay", label: "720p BluRay",
};
const checked: VodLink = {
  ...original, sourceOriginalUrl: original.url, verifiedAt: new Date().toISOString(),
  url: original.url.replace("varzeshha3-uploader.top", "farsi-servicesapi.icu"),
};
const release = JSON.parse(readFileSync(new URL("../../lib/data/media-refresh-2026-12-25-vod.json", import.meta.url), "utf8"));
const mine = release.items.find((row: { imdbCode: string }) => row.imdbCode === "tt3707104");
const [low, high] = (mine.links as VodLink[]).filter(row => row.sourceProvider === "moviesho");
const potter = release.items.find((row: { imdbCode: string }) => row.imdbCode === "tt13918446").links as VodLink[];
const retired = "https://downloads.wizardingcenter.com/Harry.Potter.and.the.Philosophers.Stone.S01E02.1080p.HEVC.x265-MeGusta.mkv";

test("Mine resumes across two delivery moves only on the exact edition and trusted hosts", () => {
  const active = { ...checked, url: checked.url.replace("farsi-servicesapi.icu", "hospital-fooriapi.icu") };
  const sources = [low, active];
  assert.equal(watchSourceSelection(sources, "tt3707104", checked.url).requested, active);
  assert.equal(savedPlayback(sources, { [checked.url]: 93 })?.source, active);
  for (const url of [checked.url + "?token=a", checked.url.replace("720p", "480p"), checked.url.replace(".icu/", ".icu.invalid/")]) {
    assert.equal(savedPlayback(sources, { [url]: 93 }), undefined);
  }
});

test("retired Harry Potter bookmarks resume episode two using only current catalog sources", () => {
  for (const [season, episode] of [[undefined, undefined], [1, undefined], [undefined, 2], [1, 2]]) {
    const { sources, requested, initialSource } = watchSourceSelection(potter, "tt13918446", retired, season, episode);
    assert.equal(requested?.episode, 2);
    assert.equal(requested?.season, 1);
    assert.equal(requested?.sourceOriginalUrl, retired);
    assert.equal(new URL(requested!.url).hostname, "dl5.sermoviedown.pw");
    assert.equal(sources[preferredPlaybackIndex(sources, initialSource)], requested);
    assert.equal(savedPlayback(sources, { [retired]: 93 }, "tt13918446", true, initialSource)?.time, 93);
  }
  assert.equal(potter.some(link => link.sourceOriginalUrl === retired), false, "no shared catalog mutation");
});

test("an explicit episode outranks a stale hint, but exact current and migrated publisher files win", () => {
  const other = watchSourceSelection(potter, "tt13918446", retired, 1, 1);
  assert.equal(other.requested?.episode, 1);
  assert.equal(other.initialSource, other.requested?.url);
  assert.equal(savedPlayback(other.sources, { [retired]: 93 }, "tt13918446", true, other.initialSource), undefined);
  const missing = watchSourceSelection(potter, "tt13918446", "https://expired.test/stale.mp4", 1, 2);
  assert.equal(missing.requested?.episode, 2);
  assert.equal(missing.initialSource, missing.requested?.url);
  assert.equal(watchSourceSelection(potter, "tt13918446", potter[0].url, 1, 2).requested, potter[0]);
  assert.equal(watchSourceSelection([low, checked], "tt3707104", original.url).requested, checked);
});

test("filename hints never select an episode in another show or from an unrecognized host or path", () => {
  assert.equal(watchSourceSelection(potter, "tt1000000", retired).requested, undefined);
  for (const url of [
    retired.replace(".com/", ".com.invalid/"), retired.replace(".com/", ".com@another.test/"),
    retired.replace("Harry.Potter", "Another.Show"), retired.replace("S01E02", "S02E02"),
    retired.replace("https:", "http:"), retired + "?extra=1",
  ]) assert.equal(watchSourceSelection(potter, "tt13918446", url).requested, undefined);
});

test("Mine keeps explicit choices and falls back to checked Persian alternatives at the closest quality", () => {
  assert.equal(low.quality, "720p");
  assert.equal(high.quality, "1080p");
  const sources = [low, high, checked];
  assert.equal(preferredPlaybackIndex(sources), 0);
  assert.equal(preferredPlaybackIndex(sources, original.url), 2, "explicit links follow a verified CDN replacement");
  assert.equal(preferredPlaybackIndex(sources, undefined, original.url), 2, "fresh CDN preserves the saved subtitle edition");
  assert.equal(preferredPlaybackIndex(sources, undefined, original.url, new Set([checked.url])), 0);
  assert.equal(preferredPlaybackIndex(sources, checked.url, undefined, new Set([checked.url])), 2, "manual retries stay possible");
  assert.equal(preferredPlaybackIndex([original, low, high]), 1);
  assert.equal(preferredPlaybackIndex([low, high, original], undefined, original.url), 0);
  for (const active of [original, checked]) {
    for (const code of [2, 3, 4]) {
      assert.equal(nextPlaybackRecovery(active, [active, high, low], new Set([active.url]), code)?.link, low);
    }
    assert.equal(nextPlaybackRecovery(active, sources, new Set([active.url, low.url, checked.url]), 2)?.link, high);
    assert.equal(nextPlaybackRecovery(active, sources, new Set(sources.map(s => s.url)), 2), undefined);
  }
});

test("changing subtitle type requires matching episode, publisher verification and Persian subtitle evidence", () => {
  for (const candidate of [
    { ...low, group: "Dubbed" }, { ...low, group: "Original" }, { ...low, group: "unknown" },
    { ...low, season: 1, episode: 1 }, { ...low, verifiedAt: null }, { ...low, sourceUrl: null },
    { ...low, url: "https://example.org/Other.mkv", fileName: "Other.mkv" },
    { ...low, url: low.url + "?expires=1" }, { ...low, release: "Dual Audio" },
    { ...low, verifiedAt: new Date(Date.now() + 86400000).toISOString() },
  ]) {
    assert.equal(verifiedSubtitleReplacement(original, candidate), false);
    assert.equal(nextPlaybackRecovery(original, [original, candidate], new Set(), 2), undefined);
  }
  assert.equal(verifiedSubtitleReplacement({ ...original, url: original.url.replace(".SoftSub.", ".English.SoftSub.") }, low), false);
  assert.equal(verifiedSubtitleReplacement({ ...original, url: "https://cdn.test/film.mkv", sourceProvider: "other" }, low), false);
  const soft = { ...low, group: "SoftSub" };
  assert.equal(nextPlaybackRecovery(original, [low, soft], new Set(), 2)?.link, soft);
  assert.equal(nextPlaybackRecovery(original, [{ ...low, fileName: "Mine.HEVC.Farsi.Subbed.mkv" }], new Set(), 2, { canPlayType: () => "" }), undefined);
});

test("a removed URL can supply progress only for its own movie or an identified episode", () => {
  const entry = { itemId: "tt3707104", url: original.url, title: "Mine", at: 1, time: 37 };
  assert.equal(savedPlayback([low], { [entry.url]: entry }, entry.itemId)?.time, 37);
  assert.equal(savedPlayback([low], { [entry.url]: entry }, "other"), undefined);
  assert.equal(savedPlayback([low], { [entry.url]: entry }, entry.itemId, true), undefined);
  assert.equal(savedPlayback([checked], { [original.url]: 19 })?.time, 19);
  const episodes = [{ ...low, season: 1, episode: 1 }, { ...high, season: 1, episode: 2 }];
  const saved = { [entry.url]: { ...entry, season: 1, episode: 2 }, [low.url]: { ...entry, url: low.url, time: 90, at: 2 } };
  assert.equal(savedPlayback(episodes, saved, entry.itemId, true)?.time, 90);
  assert.equal(savedPlayback(episodes, saved, entry.itemId, true, entry.url)?.source, episodes[1]);
  assert.equal(savedPlayback(episodes.slice(0, 1), saved, entry.itemId, true, entry.url), undefined);
});

test("viewer failure memory applies to exact files briefly and success or new checks supersede it", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  let value = "";
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: () => value, setItem: (_key: string, next: string) => { value = next; },
  } });
  try {
    const now = Date.now();
    notePlaybackResult(original, true, now);
    notePlaybackResult({ ...original, url: original.url + "?token=private" }, true, now);
    assert.doesNotMatch(value, /private/);
    assert.deepEqual([...failedPlaybackSources([original, checked, low], now)], [original.url]);
    assert.equal(failedPlaybackSources([{ ...original, verifiedAt: new Date(now + 100).toISOString() }], now + 200).size, 0);
    assert.equal(failedPlaybackSources([original], now + 600000).size, 0);
    notePlaybackResult(original, false, now + 1);
    assert.equal(failedPlaybackSources([original], now + 1).size, 0);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "sessionStorage", descriptor);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  }
});

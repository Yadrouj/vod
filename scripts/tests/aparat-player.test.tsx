import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PublisherFilmPlayer } from "../../components/publisher-film-player";
import { aparatPlayer, validPublisherPlayer } from "../../lib/publisher-player";
import type { VodItem } from "../../lib/types";

const source: NonNullable<VodItem["publisherPlayer"]> = {
  provider: "aparat",
  sourceUrl: "https://www.aparat.com/v/dml7t7q",
  embedUrl: "https://www.aparat.com/video/video/embed/videohash/dml7t7q/vt/frame",
  playbackStatus: "not-tested",
  checkedAt: "2026-12-25",
};

test("Aparat player preserves an exact, case-sensitive identifier in both URLs", () => {
  assert.deepEqual({ ...aparatPlayer("dml7t7q"), checkedAt: source.checkedAt }, source);
  assert.deepEqual(validPublisherPlayer(source), source);
  const legacy = aparatPlayer("Ab12Z");
  assert.equal(legacy?.sourceUrl, "https://www.aparat.com/v/Ab12Z");
  assert.equal(legacy?.embedUrl, "https://www.aparat.com/video/video/embed/videohash/Ab12Z/vt/frame");
  for (const uid of ["", "abc", "1234567890123", "abc-123", "abc_123", "abc/123", "aب1234", "abcde\n", " abcde", "abcde#id", "a%2Fb"]) {
    assert.equal(aparatPlayer(uid), null, uid);
  }
});

test("rejects mixed providers, different IDs and noncanonical source or embed addresses", () => {
  for (const key of ["sourceUrl", "embedUrl"] as const) {
    const url = source[key];
    for (const invalid of [
      url.replace("https:", "http:"), url.replace("www.", ""), url.replace(".com/", ".com.invalid/"),
      url.replace(".com/", ".com:443/"), url.replace(".com/", ".com:8443/"), url.replace("www.", "login@www."),
      url + "?redirect=https://example.invalid", url + "#id", url + "/", url.replace("dml7t7q", "otherId"),
      url.replace("dml7t7q", "DML7T7Q"), url.replace("dml7t7q", "%64ml7t7q"), url.replace("dml7t7q", "../dml7t7q"),
    ]) {
      assert.equal(validPublisherPlayer({ ...source, [key]: invalid }), null, invalid);
    }
  }
  assert.equal(validPublisherPlayer({ ...source, provider: "nfb" }), null);
  assert.equal(renderToStaticMarkup(<PublisherFilmPlayer source={{ ...source, embedUrl: "https://example.test" }} title="Film" />), "");
});

test("Aparat renders a localized, click-to-load poster and source link without any eager iframe", () => {
  const fa = renderToStaticMarkup(<PublisherFilmPlayer source={source} title="فیلم" />);
  const en = renderToStaticMarkup(<PublisherFilmPlayer source={source} title="Film" locale="en" />);
  assert.match(fa, /پخش فیلم از آپارات/);
  assert.match(fa, /dir="rtl"/);
  assert.match(en, /Play Film on Aparat/);
  assert.match(en, /dir="ltr"/);
  for (const html of [fa, en]) {
    assert.ok(html.includes(`href="${source.sourceUrl}"`));
    assert.match(html, /rel="noopener noreferrer"/);
    assert.match(html, /<button[^>]+disabled/);
    assert.doesNotMatch(html, /<iframe|videohash|NFB|Canada/);
  }
});

test("NFB continues to use only the approved film-specific embed path", () => {
  const sourceUrl = "https://www.nfb.ca/film/hypersensitive/";
  const nfb = { ...source, provider: "nfb" as const, sourceUrl, embedUrl: sourceUrl + "embed/player/" };
  assert.deepEqual(validPublisherPlayer(nfb), nfb);
  assert.equal(validPublisherPlayer({ ...nfb, embedUrl: source.embedUrl }), null);
  assert.match(renderToStaticMarkup(<PublisherFilmPlayer source={nfb} title="Film" />), /National Film Board of Canada/);
});

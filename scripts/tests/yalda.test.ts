import test from "node:test";
import assert from "node:assert/strict";
import { instagramProfile, isYaldaSeason } from "../../lib/yalda";

test("Yalda follows Tehran midnight and switches off without redeploying", () => {
  assert.equal(isYaldaSeason(Date.parse("2026-12-17T20:29:59Z"),""), false);
  assert.equal(isYaldaSeason(Date.parse("2026-12-17T20:30:00Z"),""), true);
  assert.equal(isYaldaSeason(Date.parse("2026-12-22T20:29:59Z"),""), true);
  assert.equal(isYaldaSeason(Date.parse("2026-12-22T20:30:00Z"),""), false);
  assert.equal(isYaldaSeason(0,"always"), true);
  assert.equal(isYaldaSeason(Date.parse("2026-12-20T00:00:00Z"),"off"), false);
});

test("configured Instagram links resolve to an Instagram profile only", () => {
  assert.equal(instagramProfile("@sarvnema.ir"),"https://www.instagram.com/sarvnema.ir/");
  assert.equal(instagramProfile("https://instagram.com/sarvnema.ir/"),"https://www.instagram.com/sarvnema.ir/");
  assert.equal(instagramProfile("https://instagram.com.evil.test/sarvnema"),null);
  assert.equal(instagramProfile(""),null);
});

import assert from "node:assert/strict";
import test from "node:test";
import { parseTorrentLink, readTorrentFragment, validExtSearch } from "../../lib/torrent-links";
import { readBookmarks, torrentHref } from "../../lib/torrent-saves";

const page = "https://ext.to/debian-netinst-123456/";
const file = "https://files.example.org/One%20Two.torrent";
const hash = "A2".repeat(20);
const magnet = "magnet:?xt=urn:btih:" + hash;

test("EXT results, public .torrent files and magnets share exactly, without server query data", () => {
  for (const [raw, kind, title] of [
    [page, "ext", "debian netinst"], [file, "file", "One Two.torrent"],
    [magnet + "&dn=%D9%81%DB%8C%D9%84%D9%85", "magnet", "فیلم"],
  ]) {
    const item = parseTorrentLink(raw);
    assert.equal(item?.kind, kind);
    assert.equal(item?.title, title);
    assert.ok(item);
    const shared = new URL(torrentHref(item.id), "https://example.org");
    assert.equal(shared.search, "?view=ext");
    assert.deepEqual(readTorrentFragment(shared.hash), item);
    const saved = { id: item.id, title };
    assert.deepEqual(readBookmarks(JSON.stringify([saved, { ...saved, title: "Spoof" }])), [saved]);
  }
});

test("only public magnet identities, never private trackers or seed URLs, reach storage and links", () => {
  const mixed = magnet + "&dn=Film+Open&tr=https://example.org/private&ws=https://example.org/file&x.pe=192.168.1.1";
  const item = parseTorrentLink(mixed);
  assert.equal(item?.url, "magnet:?xt=urn:btih:" + hash.toLowerCase() + "&dn=Film%20Open");
  assert.deepEqual(readBookmarks(JSON.stringify([{ id: "link:" + mixed, title: "Film" }])), []);
  const v2 = "urn:btmh:1220" + "01".repeat(32);
  assert.ok(parseTorrentLink(magnet + "&xt=" + v2));
  assert.ok(parseTorrentLink("magnet:?xt=" + v2));
  assert.ok(parseTorrentLink("magnet:?xt=urn:btih:" + "A2".repeat(16)));
});

test("invalid or deceptive URLs, blocked titles, malformed magnets and fragments fail closed", () => {
  for (const bad of [
    "https://ext.to/browse/?q=abc", "https://ext.to.example.org/debian-123/", "https://ext.to/%2fother-17/",
    "https://ext.to/tt33184638-234/", "https://ext.to/live_music-234/", "https://ext.to/private-14/?token=x",
    "http://ext.to/debian-123/", "javascript:alert(1)", "https://127.0.0.1/private.torrent", file + "?pass=word",
    "magnet:?xt=urn:btih:notahash", "magnet:?dn=NoHash", magnet + "&dn=Audio_Album", magnet + "&dn=ab%0Dcd",
    magnet + "&dn=%e2%80%ae", magnet + "&dn=name&dn=other", magnet + "&xt=urn:btih:" + hash,
    magnet + "&dn=" + "ab".repeat(5000), magnet + "&dn=tt33184638",
  ]) {
    assert.equal(parseTorrentLink(bad), undefined, bad.slice(0, 70));
    assert.deepEqual(readBookmarks(JSON.stringify([{ id: "link:" + bad, title: "x" }])), []);
  }
  for (const part of ["#link=%FF", "#other=" + file, "#link=javascript%3Aalert(1)"]) {
    assert.equal(readTorrentFragment(part), undefined);
  }
});

test("EXT search rejects private links as keywords and honors existing content filters", () => {
  for (const bad of [magnet, page, file, "x", "audio", "tt33184638", "a".repeat(121)]) {
    assert.equal(validExtSearch(bad), false);
  }
  assert.equal(validExtSearch("Debian netinst"), true);
  assert.equal(validExtSearch("فیلم ایرانی"), true);
});

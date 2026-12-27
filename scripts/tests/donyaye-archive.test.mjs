import test from "node:test";
import assert from "node:assert/strict";
import { looksLikeArchive, parseArchive } from "../scrape-vod-archive.mjs";
import { DONYAYE_ARCHIVE_URL, donyayeArchiveUrl } from "../../lib/donyaye-link-updates.mjs";
import { sanitizeScraperDashboardConfig } from "../scraper-dashboard-config.mjs";

function block(heading, id = "tt0111161", type = "movie") {
  return `<hr><h3>1. ${heading}</h3><p><b>IMDb Code:</b> ${id}</p>
    <p><b>Title Type:</b> ${type}</p><p><b>IMDb Rates:</b> 9.3</p>
    <p><b>SoftSub</b></p><p><a href="https://media.example/movies/1994/${id}/Film.1994.1080p.BluRay.mkv">1080p BluRay</a> / 2.71 GB</p>`;
}
test("legacy placeholder and real-year archive headings preserve the same identity", () => {
  const legacy = parseArchive(block("The Shawshank Redemption start_year"))[0];
  const current = parseArchive(block("The Shawshank Redemption 1994"))[0];
  assert.deepEqual(current, legacy);
  assert.equal(current.year, 1994);
  assert.equal(current.title, "The Shawshank Redemption");
  assert.equal(current.links.length, 1);
});
test("series without a year and numeric film titles are retained", () => {
  const items = parseArchive(block("Breaking Bad", "tt0903747", "tvSeries") + block("1917 2019", "tt8579674"));
  assert.equal(items[0].title, "Breaking Bad");
  assert.equal(items[1].title, "1917");
  assert.equal(items[1].year, 2019);
  assert.equal(parseArchive(block("Not a title", "invalid")).length, 0);
});
test("archive health no longer depends on the obsolete start_year placeholder", () => {
  assert.equal(looksLikeArchive(block("The Shawshank Redemption 1994").repeat(200)), true);
  assert.equal(looksLikeArchive("Access denied".repeat(5000)), false);
});

test("publisher archive rows keep every folder, its own quality and a quoted film filename", () => {
  const root = "https://dls2.farsi-servicesapi.icu/DonyayeSerial/series/24/Soft.Sub/S01/";
  const html = block("24", "tt0285331", "tvSeries").replace(/<p><a .+/, `
    <p><a href="${root}1080p.BluRay">1080p BluRay</a> / <a href="${root}720p.WEB-DL">720p WEB-DL</a> / <a href="${root}480p.HDTV">480p HDTV</a> / </p>
    <p><b>Dubbed</b></p>
    <p><a href="${root}World's.480p.mkv">480p</a> / 850 MB</p>`);
  const [entry] = parseArchive(html);
  assert.deepEqual(entry.links.map(({ quality, group, size }) => [quality, group, size]), [
    ["1080p", "SoftSub", null], ["720p", "SoftSub", null], ["480p", "SoftSub", null], ["480p", "Dubbed", "850 MB"],
  ]);
  assert.equal(entry.links[3].url, root + "World's.480p.mkv");
  assert.equal(entry.links[0].sourceUrl, DONYAYE_ARCHIVE_URL);
});

test("only the retired default archive moves to the new publisher, preserving custom URLs and schedules", () => {
  const old = "https://dls2.aparatchi-dlcenter.top/DonyayeSerial/donyaye_serial_all_archive.html";
  const previous = "https://dls2.farsi-servicesapi.icu/DonyayeSerial/donyaye_serial_all_archive.html";
  const current = "https://dls2.hospital-fooriapi.icu/DonyayeSerial/donyaye_serial_all_archive.html";
  const custom = "https://archive.example.org/alternate";
  for (const [siteUrl, expected] of [[old, current], [previous, current], [custom, custom], [old + "?custom=1", old + "?custom=1"]]) {
    assert.equal(donyayeArchiveUrl(siteUrl), expected);
    const video = sanitizeScraperDashboardConfig({ sources: [{ id: "video", siteUrl, enabled: false, startHour: 4 }] }).sources[0];
    assert.equal(video.siteUrl, expected);
    assert.equal(video.enabled, false);
    assert.equal(video.startHour, 4);
  }
});

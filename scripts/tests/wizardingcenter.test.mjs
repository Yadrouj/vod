import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseWizardingEpisodes, refreshWizardingCenter, SOURCE } from "../refresh-wizardingcenter.mjs";
import { applyAlternativeSourceUpdates } from "../../lib/alternative-source-links.mjs";

const token = "https://wizardingcenter.com/?wc_dl_media=sample_xyz-1";
const media = "https://downloads.wizardingcenter.com/Harry.Potter.and.the.Philosophers.Stone.S01E01.720p.HEVC.x265-MeGusta.mkv";
const card = '<details class="wc-hp-ep-card wc-hp-raw" open><summary><span class="wc-hp-ep-title">قسمت ۱</span>' +
  '<span class="wc-hp-badge-live">Soft Sub</span></summary><a href="' + token +
  '" class="wc-hp-btn wc-hp-btn-primary"><span>کیفیت 720p</span><span>579 MB</span></a></details>';
const headers = { "content-type": "application/octet-stream", "content-range": "bytes 524288-524291/607649412", "content-length": "4" };

test("Wizarding Center reads published buttons, skips inactive qualities, and distinguishes raw from subtitled editions", () => {
  assert.deepEqual(parseWizardingEpisodes(card), [{ url: token, group: "Original", episode: 1, quality: "720p", size: "579 MB" }]);
  assert.equal(parseWizardingEpisodes(card.replace("wc-hp-raw", "").replace("۱", "٢"))[0].group, "SoftSub");
  for (const html of [card.replace("wc-hp-raw", "wc-hp-soon"), card.replace("primary", "sub"),
    card.replace("primary", "primary wc-hp-btn-disabled"), card.replace('href=', 'aria-disabled="true" href='),
    card.replace(token, "#"), card.replace("https:", "http:"), card.replace(".com/", ".com.invalid/")]) {
    assert.deepEqual(parseWizardingEpisodes(html), []);
  }
});

async function fixture(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "sarvnema-wizarding-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = path.join(dir, "alternative-source-links.json");
  await writeFile(output, JSON.stringify({ version: 1, items: {
    tt1234567: { links: [] }, tt13918446: { links: [{ url: "https://example.org/other.mp4", episode: 2 }] },
  } }));
  return output;
}

function publisher(location, resultHeaders = headers, html = card) {
  return async (url, options) => {
    assert.ok(options.signal instanceof AbortSignal);
    if (url === SOURCE) {
      assert.equal(options.redirect, "error");
      return new Response(html, { headers: { "content-type": "text/html" } });
    }
    assert.equal(options.method, "HEAD");
    assert.equal(options.redirect, "manual");
    if (url === token) return new Response(null, { status: 307, headers: { location } });
    assert.equal(url, media);
    assert.equal(options.headers.Range, "bytes=524288-524291");
    return new Response(null, { status: 206, headers: resultHeaders });
  };
}

test("nightly updates merge verified episodes idempotently with unrelated links and never store article tokens", async t => {
  const output = await fixture(t);
  for (let run = 0; run < 2; run++) {
    const report = await refreshWizardingCenter({ output, fetchImpl: publisher(media) });
    assert.equal(report.verified, 1);
  }
  const snapshot = await readFile(output, "utf8");
  assert.doesNotMatch(snapshot, /wc_dl_media/);
  const { items } = JSON.parse(snapshot);
  assert.deepEqual(items.tt1234567.links, []);
  const links = items.tt13918446.links;
  assert.equal(links.length, 2);
  assert.equal(links[0].episode, 2);
  assert.equal(links[1].url, media);
  assert.equal(links[1].season, 1);
  assert.equal(links[1].episode, 1);
  assert.equal(links[1].sourceProvider, "wizardingcenter");
  assert.ok(Number.isFinite(Date.parse(links[1].verifiedAt)));
});

test("a blocked article button is reported separately from a failed media probe", async t => {
  const output = await fixture(t);
  const blocked = token + "-2";
  const ok = publisher(media, headers, card + card.replace(token, blocked));
  const report = await refreshWizardingCenter({ output, fetchImpl: (url, options) =>
    url === blocked ? new Response(null, { status: 403 }) : ok(url, options) });
  assert.equal(report.candidates, 2);
  assert.equal(report.unresolved, 1);
  assert.equal(report.verified, 1);
  assert.equal(report.unverified, 0);
  assert.doesNotMatch(await readFile(output, "utf8"), /wc_dl_media/);
});

test("redirects are validated before a second HEAD and bad range responses leave the snapshot untouched", async t => {
  const output = await fixture(t);
  const before = await readFile(output, "utf8");
  for (const location of [media.replace("https:", "http:"), media.replace("downloads.", "guest@downloads."),
    media.replace(".com/", ".com:8080/"), media.replace(".com/", ".com.invalid/"), media.replace("E01", "E02"),
    media.replace("720p", "1080p"), media + "?signed=secret", media.replace("S01", "S02")]) {
    let requests = 0;
    await assert.rejects(refreshWizardingCenter({ output, fetchImpl: (...args) => {
      requests++;
      return publisher(location)(...args);
    } }), /range check/);
    assert.equal(requests, 2);
  }
  for (const invalid of [{ "content-type": "text/html" }, { "content-range": "bytes 0-3/12345678" }, { "content-length": "17" }]) {
    await assert.rejects(refreshWizardingCenter({ output, fetchImpl: publisher(media, { ...headers, ...invalid }) }), /range check/);
  }
  assert.equal(await readFile(output, "utf8"), before);
});

test("independent releases at the same resolution survive updated episode headings", () => {
  const sub = card.replace("wc-hp-raw", "wc-hp-live").replace(token, token + "_sub")
    .replace("wc-hp-ep-title", "wc-hp-ep-title extra").replace("قسمت ۱", "<b>قسمت ۱</b>");
  const parsed = parseWizardingEpisodes(card + sub + card);
  assert.deepEqual(parsed.map(link => link.group), ["Original", "SoftSub"]);
});

test("numbered cards preserve mixed subtitle editions and normalize the HD and 4K labels", () => {
  const button = (format, detail, size) =>
    `<a class="wc-hp-btn wc-hp-btn-primary" href="${token}_${format}">` +
    `<span>کیفیت <bdi>${format}</bdi><small class="wc-hp-detail">${detail}</small></span>` +
    `<span class="wc-hp-size">${size}</span></a>`;
  const html = '<details class="wc-hp-ep-card" id="episode-2" open><summary>' +
    '<span class="wc-hp-num">قسمت <b>۲</b></span><span class="wc-hp-main">' +
    '<span class="wc-hp-ep-title">کلاه گروه‌بندی</span></span></summary>' +
    button("1080p", "PSA x265، سافت‌ساب فارسی", "۸۸۴ MB") +
    button("720p", "x265، سافت‌ساب فارسی", "۴۰۰ MB") +
    button("1080pHD", "x264", "4.07 GB") +
    button("4K", "PSA x265 HDR، سافت‌ساب فارسی", "2.23 GB") + '</details>';
  assert.deepEqual(parseWizardingEpisodes(html).map(link => [link.episode, link.quality, link.group, link.size]), [
    [2, "1080p", "SoftSub", "884 MB"], [2, "720p", "SoftSub", "400 MB"],
    [2, "1080p", "Original", "4.07 GB"], [2, "2160p", "SoftSub", "2.23 GB"],
  ]);
  assert.deepEqual(parseWizardingEpisodes(html.replace("episode-2", "episode-1")), []);
  assert.deepEqual(parseWizardingEpisodes(html.replace("wc-hp-ep-card", "wc-hp-ep-card wc-hp-soon")), []);
});

test("the direct series mirror requires a matching path, resolution and episode and supports ranged GET", async t => {
  const root = "https://dl5.sermoviedown.pw/Series/2026/Harry.Potter/S1/";
  const high = root + "1080HD/Harry.Potter.S01E01.1080p.AMZN.WEB-DL.DDP5.1.H.264.Sermovie.mkv";
  const low = root + "720x265/Harry.Potter.and.the.Philosophers.Stone.S01E02.720p.HEVC.x265-MeGusta.Sermovie.mkv";
  const primary = card.replace(token, high).replace("720p", "1080p");
  const article = primary + card.replace(token, low).replace("۱", "۲");
  assert.deepEqual(parseWizardingEpisodes(article).map(v => [v.episode, v.quality]), [[1, "1080p"], [2, "720p"]]);
  for (const address of [high.replace("dl5.", "bad."), high.replace(".pw/", ".pw.invalid/"), high + "?token=x",
    high.replace("S01E01", "S01E02"), high.replace("1080HD", "720x265"), high.replace("/S1/", "/S2/"),
    high.replace("AMZN", "trailer"), high.replace("1080p", "720p"), high.replace("https:", "http:")]) {
    assert.deepEqual(parseWizardingEpisodes(primary.replace(high, address)), []);
  }
  const output = await fixture(t);
  const calls = [];
  const report = await refreshWizardingCenter({ output, fetchImpl: async (url, options) => {
    if (url === SOURCE) return new Response(article, { headers: { "content-type": "text/html" } });
    calls.push([url, options.method]);
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers.Range, "bytes=524288-524291");
    if (options.method === "HEAD" && url === high) return new Response(null, { status: 200 });
    return new Response(null, { status: 206, headers });
  } });
  assert.deepEqual(calls, [[high, "HEAD"], [high, "GET"], [low, "HEAD"]]);
  assert.equal(report.verified, 2);
  const saved = JSON.parse(await readFile(output, "utf8")).items.tt13918446.links;
  assert.deepEqual(saved.slice(1).map(link => link.fileName), [high.split("/").at(-1), low.split("/").at(-1)]);
});

test("only repeated missing responses suppress an exact old file and a later healthy probe restores it", async t => {
  const output = await fixture(t);
  await refreshWizardingCenter({ output, fetchImpl: publisher(media) });
  const id = "tt13918446";
  const initial = JSON.parse(await readFile(output, "utf8")).items[id].links[1];
  const other = { ...initial, url: media.replace("HEVC.x265", "SoftSub.x264"), group: "SoftSub" };
  const item = { id, links: [initial, other] };
  const current = async () => applyAlternativeSourceUpdates(item, JSON.parse(await readFile(output, "utf8"))).links.map(link => link.url);
  const requests = [];
  let getStatus = 503;
  const probe = async (url, options) => {
    if (url === SOURCE) return new Response(null, { status: 502 });
    assert.equal(url, media);
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers.Range, "bytes=524288-524291");
    requests.push(options.method);
    const status = options.method === "HEAD" ? 404 : getStatus;
    return new Response(null, { status, headers: status === 206 ? headers : undefined });
  };
  await assert.rejects(refreshWizardingCenter({ output, fetchImpl: probe }), /range check/);
  assert.deepEqual(requests, ["HEAD", "GET"]);
  assert.deepEqual(await current(), [media, other.url]);
  getStatus = 404;
  const report = await refreshWizardingCenter({ output, fetchImpl: probe });
  assert.equal(report.articleAvailable, false);
  assert.equal(report.unavailable, 1);
  assert.deepEqual(await current(), [other.url]);
  getStatus = 206;
  const restored = await refreshWizardingCenter({ output, fetchImpl: probe });
  assert.equal(restored.verified, 1);
  assert.deepEqual(await current(), [media, other.url]);
});

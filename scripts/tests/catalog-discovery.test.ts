import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../../app/api/discover/route";
import { musicEntries, rankDiscoveries, videoEntries } from "../../lib/catalog-discovery";
import { discoverIntent } from "../../lib/discovery-intent";
import { discoveryPrompts, isDescriptionPrompt, type DiscoverKind } from "../../lib/discover-links";
import { DiscoveryVectors } from "../../lib/discovery-vectors";
import type { MusicTrack } from "../../lib/music-types";
import type { VodCard } from "../../lib/types";

function video(id: string, title: string, fields: Partial<VodCard> = {}): VodCard {
  return {
    id, title, imdbCode: id, type: "movie", year: 2005, imdbRating: 7, imdbVotes: 100,
    genres: [], countries: [], languages: [], posterUrl: null, backdropUrl: null, runtimeMinutes: 85,
    overview: null, qualities: [], groups: [], linksCount: 1, ...fields,
  };
}

const catalog = [
  video("tt1000001", "Futures", { genres: ["Sci-Fi"], overview: "A traveller invents a time machine." }),
  video("tt1000002", "Dark", { type: "series", countries: ["South Korea"], genres: ["Mystery"] }),
  video("tt1000003", "Hidden", { type: "series", genres: ["Mystery"], imdbRating: 10 }),
  video("tt1000004", "Night", { overview: "A thief steals secrets through dreams.", year: 2010 }),
  video("tt1000005", "Preview", { genres: ["Sci-Fi"], overview: "Time travelling", groups: ["Trailer"] }),
  video("tt33184638", "Paris Has Fallen", { genres: ["Sci-Fi"], overview: "Time travelling" }),
  video("tt1000006", "Test", { genres: ["Comedy"], countries: ["Iran"], languages: ["Persian"] }),
  video("tt1000007", "Long", { genres: ["Comedy"], countries: ["Iran"], runtimeMinutes: 95 }),
  video("tt1000008", "Example Film", { persianTitle: "فیلم تستی", imdbRating: 8 }),
];

async function search(query: string, kind: DiscoverKind = "all") {
  return rankDiscoveries(await videoEntries(catalog), discoverIntent(query, kind), "fa");
}

test("description clues work across languages without returning previews or removed titles", async () => {
  for (const query of ["فیلم علمی تخیلی درباره سفر در زمان", "Sci-fi films about time travel"]) {
    const items = await search(query);
    assert.deepEqual(items.map(item => item.href), ["/tt1000001"]);
    assert.match(items[0].reason, /سفر در زمان/);
  }
  assert.equal((await search("فیلمی درباره دزد رویا"))[0].title, "Night");
  assert.equal((await search("a movie about a thief in dreams"))[0].title, "Night");
  assert.equal((await search("فیلم تستی"))[0].href, "/tt1000008");
});

test("format, country, language, year and duration constrain results", async () => {
  for (const query of ["سریال معمایی کره‌ای", "Korean mystery series"]) {
    const matches = await search(query);
    assert.deepEqual(matches.map(match => match.title), ["Dark"]);
    assert.match(matches[0].reason, /کره جنوبی/);
  }
  for (const query of ["Iranian comedy under 90 minutes", "کمدی ایرانی زیر ۹۰ دقیقه", "Persian comedy ۲۰۰۵"]) {
    assert.deepEqual((await search(query)).map(match => match.title), ["Test"]);
  }
  assert.equal((await search("thief after 2009"))[0].title, "Night");
  assert.equal((await search("کمدی زیر ۲ ساعت")).length, 2);
  assert.deepEqual(await search("thief before 2009"), []);
  assert.deepEqual(await search("Korean mystery series", "film"), []);
});

test("unsupported text and generic formats leave room for a request instead of arbitrary hits", async () => {
  for (const query of ["", "   ", "?????", "فیلم", "a movie", "موسیقی", "xxyynone", "mystery blargzz"]) {
    assert.deepEqual(await search(query), []);
  }
});

test("rarer clues carry more weight in titles, and repeated requests reuse only their original snapshot", async () => {
  const items = [
    video("tt101", "Midnight", { overview: "An eclipse", imdbRating: 9 }),
    video("tt102", "Eclipse", { overview: "At midnight", imdbRating: 9 }),
    ...Array.from({ length: 10 }, (_, n) => video("other" + n, "Midnight " + n)),
  ];
  const metadata = {};
  const rows = await videoEntries(items, metadata);
  assert.equal(await videoEntries(items, metadata), rows);
  assert.notEqual(await videoEntries([...items], metadata), rows);
  assert.equal(rankDiscoveries(rows, discoverIntent("eclipse midnight", "film"), "en")[0].title, "Eclipse");
  assert.equal(rankDiscoveries(rows, discoverIntent("midnight", "film"), "en").length, 6);
});

test("music uses local playlist evidence, verified aliases and public track links only", () => {
  const artist = { slug: "singer-name", name: "خواننده تستی", sourceUrl: "" };
  const base: MusicTrack = {
    id: "song", kind: "track", title: "Journey", persianTitle: "حس جاده", artist, artists: [artist],
    category: "", folder: { root: "Music", year: null, month: null, day: null }, description: null,
    publishedAt: null, sourceUrl: "", coverUrl: null, sources: [{ kind: "stream", url: "private", label: "" }],
  };
  const rows = musicEntries({
    tracks: [base, { ...base, id: "other" }, { ...base, id: "missing", sources: [] }],
    playlists: [{ trackIds: ["song", "missing"], mood: "road", scope: "persian", title: "جاده" }],
    singers: [{ slug: "singer-name", name: "Visitor", nameFa: artist.name, aliases: ["Visitor"], artistSlugs: ["singer-name"] }],
  });
  for (const query of ["آهنگ ایرانی برای جاده", "Persian music for a road trip"]) {
    const items = rankDiscoveries(rows, discoverIntent(query, "all"), "fa");
    assert.deepEqual(items.map(match => match.href), ["/music/song"]);
    assert.match(items[0].reason, /جاده/);
    assert.equal(JSON.stringify(items).includes("private"), false);
  }
  assert.equal(rankDiscoveries(rows, discoverIntent("songs by Visitor", "music"), "en").length, 2);
  assert.deepEqual(rankDiscoveries(rows, discoverIntent("jazz music", "music"), "fa"), []);
});

test("API bounds input and avoids reading snapshots for invalid or empty prompts", async () => {
  const request = (search: string) => GET(new Request("https://example.com/api/discover?" + search));
  assert.equal((await request("q=" + "x".repeat(161))).status, 400);
  assert.equal((await request("kind=unknown")).status, 400);
  assert.equal((await request("locale=unknown")).status, 400);
  assert.deepEqual(await (await request("q=x")).json(), { items: [] });
});

test("sparse cosine weights rare clues, normalizes the whole document and de-duplicates repeats", () => {
  const space = new DiscoveryVectors();
  space.add(0, ["common", "rare", "rare"]);
  space.add(1, ["common", "rare", "unrelated"]);
  space.add(2, ["common"]);
  space.add(3, ["rare"]);
  space.add(4, ["common"]);
  space.finish(5);
  const ranked = space.nearest(["common", "rare", "common"]);
  assert.ok(Math.abs(ranked.get(0)!.cosine - 1) < 1e-6);
  assert.ok(ranked.get(0)!.cosine > ranked.get(1)!.cosine);
  assert.ok(ranked.get(3)!.cosine > ranked.get(2)!.cosine);
  assert.deepEqual(ranked.get(0)!.evidence, ["common", "rare"]);
  assert.equal(space.nearest(["unseen"]).size, 0);
});

test("conversational Persian, mixed scripts and a misspelled scene clue find the same English synopsis", async () => {
  const rows = await videoEntries([
    video("tt2001", "The Academy", { overview: "An orphaned boy enrolls in a school of wizardry." }),
    video("tt2002", "Sports", { overview: "A boy at school plays football.", imdbRating: 10, imdbVotes: 300000 }),
    video("tt2003", "Night", { overview: "A thief steals secrets through dream-sharing." }),
    video("tt2004", "Nightmares", { overview: "The girl has disturbing dreams." }),
    video("tt2005", "Parallel", { overview: "A computer hacker discovers his life is a simulation." }),
    video("tt2006", "Game", { type: "series", countries: ["South Korea"], overview: "Players compete in deadly games." }),
    video("tt2007", "Teacher", { type: "series", overview: "A chemistry teacher sells methamphetamine." }),
  ]);
  for (const [query, expected, reason] of [
    ["یه فیلم که توش یه پسر میره مدرسه جادوگری", "The Academy", "جادو"],
    ["I forgot its name, a boy goes to a school of wizadry", "The Academy", "پسر"],
    ["اون فیلمه که تو خواب بقیه میرن و چیزی میدزدن", "Night", "سرقت"],
    ["فیلمی که توش یه hacker متوجه میشه دنیا شبیه‌سازیه", "Parallel", "شبیه‌سازی"],
    ["اون سریاله که یه معلم شیمی مواد می‌سازه", "Teacher", "مواد مخدر"],
    ...discoveryPrompts.slice(0, 2).flatMap(prompt => [prompt.fa, prompt.en].map(q =>
      [q, prompt.kind === "series" ? "Game" : "The Academy", prompt.kind === "series" ? "مرگبار" : "مدرسه"])),
  ]) {
    const matches = rankDiscoveries(rows, discoverIntent(query, "all"), "fa");
    assert.deepEqual(matches.map(item => item.title), [expected], query);
    assert.ok(matches[0].reason.includes(reason), query);
  }
  for (const query of ["movie about a thief in space", "magic school qqqqq", "dreamy thief", "a film with deadly games"]) {
    assert.deepEqual(rankDiscoveries(rows, discoverIntent(query, "all"), "en"), [], query);
  }
});

test("incomplete story clues are only used when needed and never reported as confirmed evidence", async () => {
  const rows = await videoEntries([
    video("tt510", "Escape", { overview: "Two friends escape from prison." }),
    video("tt511", "A bank", { overview: "A banker leaves his job." }),
  ]);
  const items = rankDiscoveries(rows, discoverIntent("فیلم درباره بانکداری که از زندان فرار می‌کنه", "film"), "en");
  assert.deepEqual(items.map(item => item.title), ["Escape"]);
  assert.match(items[0].reason, /Prison/);
  assert.doesNotMatch(items[0].reason, /Bank/);
});

test("negative genre, spelled out duration, and release window are strict", async () => {
  const rows = await videoEntries([
    video("tt310", "Snow", { genres: ["Comedy", "Family"], overview: "A family meets for Christmas." }),
    video("tt311", "Scary", { genres: ["Comedy", "Horror"], overview: "A Christmas nightmare." }),
    video("tt312", "Slow", { genres: ["Comedy"], runtimeMinutes: 120, overview: "Christmas Eve." }),
    video("tt313", "Early", { genres: ["Comedy"], year: 1982, overview: "Christmas Eve." }),
  ]);
  for (const query of [
    "Christmas comedy after 2000 under two hours without horror",
    "فیلم کمدی کریسمسی بعد از ۲۰۰۰ زیر دو ساعت که ترسناک نباشه",
  ]) {
    assert.deepEqual(rankDiscoveries(rows, discoverIntent(query, "all"), "en").map(item => item.title), ["Snow"]);
  }
});

test("music combines playlist context with track metadata and directs exact artists to verified profiles", () => {
  const artist = { slug: "معین", name: "معین", sourceUrl: "" };
  const track: MusicTrack = {
    id: "one", kind: "track", title: "One", persianTitle: "یک", artist, artists: [artist], moods: ["Instrumental", "Ambient"],
    category: "", folder: { root: "Music", year: null, month: null, day: null }, description: null,
    publishedAt: null, sourceUrl: "", coverUrl: null, sources: [{ kind: "stream", url: "private", label: "" }],
  };
  const different = { ...artist, name: "معین زد", slug: "moein-z" };
  const rows = musicEntries({
    tracks: [track, { ...track, id: "two", title: "Two", moods: ["Jazz"], artist: different, artists: [different] }],
    playlists: [{ trackIds: ["one", "two"], mood: "focus", scope: "persian", title: "تمرکز" }],
    singers: [{ slug: "moein", name: "Moein", nameFa: "معین", aliases: [], artistSlugs: ["معین"], archiveTrackCount: 15 }],
  });
  for (const query of ["آهنگ آروم و بی‌کلام برای درس خوندن", "A calming song for studying without lyrics",
    discoveryPrompts[2].en, discoveryPrompts[2].fa]) {
    const found = rankDiscoveries(rows, discoverIntent(query, "all"), "en");
    assert.deepEqual(found.map(item => item.href), ["/music/one"]);
    assert.match(found[0].reason, /Instrumental/);
    assert.match(found[0].reason, /Focus/);
  }
  for (const query of ["Moien", "Moein", "آهنگ‌های معین"]) {
    const found = rankDiscoveries(rows, discoverIntent(query, "all"), "fa");
    assert.deepEqual(found.map(item => item.href), ["/music/artists/moein", "/music/one"]);
  }
  for (const query of ["music to study without jazz", "موسیقی برای مطالعه بدون جاز"]) {
    assert.deepEqual(rankDiscoveries(rows, discoverIntent(query, "all"), "fa").map(item => item.href), ["/music/one"]);
  }
});

test("live search routes sentence prompts while preserving names", () => {
  for (const query of ["اون فیلمه که تو خواب میرن", "a film where a boy goes to school", "Music for studying"]) {
    assert.equal(isDescriptionPrompt(query), true);
  }
  for (const query of ["معین", "Harry Potter", "No Country for Old Men", "The Movie", "آهنگ‌های معین"]) {
    assert.equal(isDescriptionPrompt(query), false);
  }
});

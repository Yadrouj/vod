import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../../app/api/discover/route";
import { musicEntries, rankDiscoveries, videoEntries } from "../../lib/catalog-discovery";
import { discoverIntent } from "../../lib/discovery-intent";
import type { DiscoverKind } from "../../lib/discover-links";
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

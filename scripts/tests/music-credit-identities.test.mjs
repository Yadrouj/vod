import test from "node:test";
import assert from "node:assert/strict";
import { buildArtists, canonicalizeTrackArtists, slugify } from "../music-catalog.mjs";

const songUrl = "https://music.example/song";
const tag = (name, slug = slugify(name), aliases = []) => ({
  name, slug, aliases, sourceUrl: `https://music.example/artists/${encodeURIComponent(slug)}`,
});
const song = (englishArtist, artists, extra = {}) => ({
  id: "song", title: "Song", category: "Pop", englishArtist,
  artist: artists[0], artists, sourceUrl: songUrl,
  sources: [{ url: "https://media.example/song.mp3", provider: "rozmusic" }],
  ...extra,
});
const normalize = track => canonicalizeTrackArtists(track, songUrl);

test("reordered duet tags match whole aliases, not Persian tag positions", () => {
  const hamid = tag("حمید هیراد", undefined, ["Hamid Hiraad"]);
  const ragheb = tag("راغب", undefined, ["Ragheb"]);
  const tags = [ragheb, hamid, tag("Ragheb"), tag("Hamid Hiraad")];
  const result = normalize(song("Hamid Hiraad & Ragheb", tags));
  assert.deepEqual(result.artists, [
    { ...hamid, slug: "hamid-hiraad", aliases: [hamid.slug] },
    { ...ragheb, slug: "ragheb", aliases: [ragheb.slug] },
  ]);
  assert.deepEqual(normalize(song("Hamid Hiraad & Ragheb", [...tags].reverse())).artists, result.artists);
  assert.equal(result.artist, result.artists[0]);
});

test("Latin aliases can identify the corresponding Persian tag", () => {
  const hamid = tag("حمید هیراد");
  const ragheb = tag("راغب");
  const result = normalize(song("Hamid Hiraad & Ragheb", [
    ragheb, hamid, tag("Hamid Hiraad", undefined, [hamid.slug]), tag("Ragheb", undefined, [ragheb.slug]),
  ]));
  assert.deepEqual(result.artists.map(a => [a.slug, a.name, a.sourceUrl]), [
    ["hamid-hiraad", hamid.name, hamid.sourceUrl],
    ["ragheb", ragheb.name, ragheb.sourceUrl],
  ]);
});

test("unlinked duet translations remain separate English credits with their own sources", () => {
  const hamid = tag("Hamid Hiraad");
  const ragheb = tag("Ragheb");
  const result = normalize(song("Hamid Hiraad & Ragheb", [tag("راغب"), tag("حمید هیراد"), ragheb, hamid]));
  assert.deepEqual(result.artists, [hamid, ragheb]);
  const withoutLatin = normalize(song("Hamid Hiraad & Ragheb", [tag("راغب"), tag("حمید هیراد")]));
  assert.deepEqual(withoutLatin.artists.map(a => [a.slug, a.name, a.sourceUrl, a.aliases]), [
    [hamid.slug, hamid.name, songUrl, []], [ragheb.slug, ragheb.name, songUrl, []],
  ]);
});

test("one Persian tag cannot become both singer and DJ in a remix credit", () => {
  const asef = tag("آصف آریا", undefined, ["Asef Aria"]);
  const dj = tag("DJ Siako");
  const result = normalize(song("DJ Siako & Asef Aria", [asef, dj]));
  assert.deepEqual(result.artists, [dj, { ...asef, slug: "asef-aria", aliases: [asef.slug] }]);
  assert.ok(!result.artists[0].aliases.includes(asef.slug));
});

test("an exact Latin DJ credit is not relabeled by an unrelated lone Persian tag", () => {
  const asef = tag("آصف آریا");
  const dj = tag("DJ Siako");
  assert.deepEqual(normalize(song("DJ Siako", [asef, dj])).artists, [dj]);
});

test("a DJ credit alone does not translate an unlinked singer tag", () => {
  const result = normalize(song("DJ Siako", [tag("آصف آریا")]));
  assert.deepEqual(result.artists, [{ slug: "dj-siako", name: "DJ Siako", aliases: [], sourceUrl: songUrl }]);
});

test("one singer with one Persian candidate retains its translation and source", () => {
  const singer = tag("محسن یگانه", undefined, ["Mohsen Yeganeh", "محسن يگانه"]);
  const input = song("Mohsen Yeganeh", [singer]);
  const before = structuredClone(input);
  const result = normalize(input);
  assert.equal(result.artist.name, singer.name);
  assert.equal(result.artist.slug, "mohsen-yeganeh");
  assert.equal(result.artist.sourceUrl, singer.sourceUrl);
  assert.deepEqual(result.artist.aliases.map(slugify), [singer.slug]);
  assert.deepEqual(input, before);
  assert.equal(result.sources, input.sources);
  assert.deepEqual(normalize(result), result);
});

test("a genuine unlinked single-singer translation remains supported", () => {
  const singer = tag("محسن یگانه");
  const result = normalize(song("Mohsen Yeganeh", [singer]));
  assert.deepEqual(result.artist, { ...singer, slug: "mohsen-yeganeh", aliases: [singer.slug] });
  assert.deepEqual(normalize(song("Mohsen Yeganeh", [tag("Mohsen Yeganeh"), singer])).artist, result.artist);
});

test("conflicting Latin artist evidence prevents single-singer translation guessing", () => {
  const result = normalize(song("Mohsen Yeganeh", [tag("آصف آریا"), tag("Asef Aria")]));
  assert.deepEqual(result.artists, [{ slug: "mohsen-yeganeh", name: "Mohsen Yeganeh", aliases: [], sourceUrl: songUrl }]);
});

test("another performer's whole aliases are not copied onto either duet credit", () => {
  const hamid = tag("Hamid Hiraad", undefined, ["Ragheb", "راغب", "Hamid Hiraad & Ragheb", "Hamid-Hiraad-Official"]);
  const ragheb = tag("Ragheb", undefined, ["Hamid Hiraad"]);
  const result = normalize(song("Hamid Hiraad & Ragheb", [hamid, ragheb, tag("راغب", undefined, ["Ragheb"])]));
  assert.deepEqual(result.artists, [
    { ...hamid, aliases: ["Hamid-Hiraad-Official"] },
    { ...ragheb, name: "راغب", sourceUrl: tag("راغب").sourceUrl, aliases: ["راغب"] },
  ]);
  const profiles = buildArtists([result]);
  assert.deepEqual(profiles.find(a => a.slug === hamid.slug).aliases, ["Hamid-Hiraad-Official"]);
  assert.deepEqual(profiles.find(a => a.slug === ragheb.slug).aliases, ["راغب"]);
});

test("a shared incidental alias is not evidence that two tags name the same singer", () => {
  const hamid = tag("Hamid Hiraad", undefined, ["shared-credit"]);
  const other = tag("خواننده دیگر", undefined, ["shared-credit"]);
  const result = normalize(song("Hamid Hiraad & Ragheb", [other, hamid, tag("Ragheb")]));
  assert.equal(result.artist.name, hamid.name);
  assert.equal(result.artist.sourceUrl, hamid.sourceUrl);
  assert.ok(!result.artist.aliases.includes(other.slug));
});

test("one unrelated Latin tag cannot claim both singers through collaborator aliases", () => {
  const unrelated = tag("Other Singer", undefined, ["Hamid Hiraad", "Ragheb"]);
  const result = normalize(song("Hamid Hiraad & Ragheb", [unrelated]));
  assert.deepEqual(result.artists, [
    { slug: "hamid-hiraad", name: "Hamid Hiraad", aliases: [], sourceUrl: songUrl },
    { slug: "ragheb", name: "Ragheb", aliases: [], sourceUrl: songUrl },
  ]);
});

test("aliases owned by unrelated raw artists are not promoted to the credited singer", () => {
  const singer = tag("Hamid Hiraad", undefined, ["Amir Abbas Golab", "امیر عباس گلاب", "Hamid-Hiraad-Official"]);
  const result = normalize(song("Hamid Hiraad", [singer, tag("Amir Abbas Golab"), tag("امیر عباس گلاب")]));
  assert.deepEqual(result.artist, { ...singer, aliases: ["Hamid-Hiraad-Official"] });
});

test("ambiguous Persian alias claims do not pick whichever tag appears first", () => {
  const tags = [tag("خواننده اول", undefined, ["Hamid Hiraad"]), tag("خواننده دوم", undefined, ["Hamid Hiraad"])];
  const expected = [{ slug: "hamid-hiraad", name: "Hamid Hiraad", aliases: [], sourceUrl: songUrl }];
  assert.deepEqual(normalize(song("Hamid Hiraad", tags)).artists, expected);
  assert.deepEqual(normalize(song("Hamid Hiraad", [...tags].reverse())).artists, expected);
});

test("description credits preserve both performers without using a tag-name prefix", () => {
  const input = song("", [tag("Habib Koite"), tag("حبیب محبیان", undefined, ["Habib Mohebian"])]);
  input.description = "Download New Music Habib & Habib Koite – Song With Text";
  const result = normalize(input);
  assert.deepEqual(result.artists.map(a => [a.slug, a.name]), [["habib", "Habib"], ["habib-koite", "Habib Koite"]]);
  assert.equal(result.artists[0].sourceUrl, songUrl);
  assert.deepEqual(result.artists[0].aliases, []);
});

test("tracks without English credits retain the existing raw-credit fallback", () => {
  const artists = [tag("حمید هیراد"), tag("راغب")];
  assert.deepEqual(normalize(song("", artists)).artists, artists);
});

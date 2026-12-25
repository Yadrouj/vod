import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../../app/api/torrents/route";
import { archiveTorrentById, archiveTorrents, validArchiveId } from "../../lib/archive-torrents";
import { searchTorrents } from "../../lib/distribution-torrents";

const doc = {
  identifier: "Sample-Film_1980.2", title: "Sample Film", year: "1980", mediatype: "movies",
  licenseurl: "http://creativecommons.org/licenses/by/3.0/", collection: ["opensource_movies"],
};
const file = { name: doc.identifier + "_archive.torrent", format: "Archive BitTorrent", size: "5200", source: "metadata" };
const listing = { metadata: doc, files: [file] };

function fixture(payload: unknown) {
  return async () => Response.json(payload);
}

test("title search quotes normalized text, only reads metadata, and verifies each public file", async () => {
  const calls: string[] = [];
  const result = await archiveTorrents({ query: 'Sample:"Film" *', type: "movies" }, async (input, init) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    assert.equal(url.origin, "https://archive.org");
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal);
    if (url.pathname === "/advancedsearch.php") {
      const q = url.searchParams.get("q")!;
      assert.match(q, /mediatype:movies AND format:"Archive BitTorrent" AND title:"sample film"/);
      assert.match(q, /licenseurl:"https:\/\/creativecommons.org\/publicdomain\/zero\/1.0\/"/);
      assert.doesNotMatch(q, /\*/);
      return Response.json({ response: { docs: [doc, doc, { ...doc, identifier: "skip", title: "Different film" }] } });
    }
    return Response.json(listing);
  });
  assert.deepEqual(calls, ["/advancedsearch.php", "/metadata/" + doc.identifier]);
  assert.deepEqual(result, [{
    id: doc.identifier, title: doc.title, year: 1980, type: "movies", license: "CC BY 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
    sourceUrl: "https://archive.org/details/" + doc.identifier,
    downloadUrl: "https://archive.org/download/" + doc.identifier + "/" + file.name, size: 5200,
  }]);
});

test("exact lookups support non-audio collections and public domain licenses", async () => {
  for (const mediatype of ["software", "data", "texts", "image", "web"]) {
    const metadata = { ...doc, mediatype, licenseurl: "https://creativecommons.org/publicdomain/mark/1.0/" };
    const item = await archiveTorrentById(doc.identifier, fixture({ ...listing, metadata }));
    assert.equal(item?.type, mediatype);
    assert.equal(item?.license, "Public Domain Mark 1.0");
  }
});

test("arbitrary URLs, invalid identifiers, blocked titles, and one-letter searches never leave the server", async () => {
  const blocked = async () => { throw new Error("Unexpected fetch"); };
  for (const value of ["https://example.net", "../x", "a?b", "foo#bar", "a%2Fb", "A".repeat(101), "a..b", "ab\\cd"]) {
    assert.equal(validArchiveId(value), false);
    assert.equal(await archiveTorrentById(value, blocked), null);
  }
  assert.equal(await archiveTorrentById("tt33184638", blocked), null);
  for (const query of ["x", "!!!", "Paris Has Fallen"]) {
    assert.deepEqual(await archiveTorrents({ query, type: "all" }, blocked), []);
  }
});

test("never invent a download for absent, private, wrong-case or non-torrent files", async () => {
  for (const files of [
    [], [{ ...file, name: file.name.toLowerCase() }], [{ ...file, format: "Metadata" }],
    [{ ...file, private: "true" }], [{ ...file, size: "0" }], [{ ...file, size: "4194305" }], [{ ...file, name: "../" + file.name }],
    [file, { name: "album.mp3", source: "original" }],
  ]) {
    assert.equal(await archiveTorrentById(doc.identifier, fixture({ metadata: doc, files })), null);
  }
  assert.equal(await archiveTorrentById(doc.identifier, fixture({ ...listing, is_dark: true })), null);
});

test("revalidates identity, media type and license in the final metadata response", async () => {
  for (const changes of [
    { identifier: doc.identifier.toLowerCase() }, { title: "Paris Has Fallen" }, { "access-restricted-item": "true" },
    { mediatype: "audio" }, { mediatype: "collection" }, { collection: "live_music" }, { title: "Sample Music Video" },
    { licenseurl: undefined }, { licenseurl: "https://creativecommons.org.example.org/licenses/by/3.0/" },
    { licenseurl: "https://creativecommons.org/licenses/by-nc-nd/4.0/" },
  ]) {
    const payload = { ...listing, metadata: { ...doc, ...changes } };
    assert.equal(await archiveTorrentById(doc.identifier, fixture(payload)), null, JSON.stringify(changes));
  }
});

test("limits metadata fan-out to two batches, preserves valid results and supports Persian titles", async () => {
  const docs = Array.from({ length: 13 }, (_, n) => ({
    ...doc, title: "کتاب باغ", identifier: "book-" + n, mediatype: "texts",
  }));
  let requests = 0;
  const found = await archiveTorrents({ query: "كتاب باغ", type: "all" }, async input => {
    const url = new URL(String(input));
    if (url.pathname === "/advancedsearch.php") {
      assert.ok(url.searchParams.get("q")?.includes('title:"کتاب باغ"'));
      return Response.json({ response: { docs } });
    }
    requests++;
    const id = url.pathname.split("/").at(-1);
    if (id === "book-1") return new Response(null, { status: 503 });
    const metadata = docs.find(d => d.identifier === id);
    return Response.json({ metadata, files: [{ ...file, name: id + "_archive.torrent" }] });
  });
  assert.equal(requests, 8);
  assert.equal(found.length, 7);
});

test("route rejects mixed or oversized parameters, and surfaces metadata errors distinctly from no results", async () => {
  for (const query of ["q=x", "q=" + "a".repeat(121), "item=../x", "item=ab&q=cd", "q=ab&type=audio"]) {
    const response = await GET(new Request("https://example.org/api/torrents?" + query));
    assert.equal(response.status, 400);
  }
  await assert.rejects(archiveTorrents({ query: "Sample", type: "all" }, fixture({ error: "search failed" })));
  await assert.rejects(archiveTorrentById(doc.identifier, async () =>
    new Response("{}", { headers: { "content-length": "2000000" } })));
});

const ubuntu = "https://releases.ubuntu.com/24.04/";
const debian = "https://cdimage.debian.org/debian-cd/current/amd64/bt-cd/";
const desktop = "ubuntu-24.04.5.1-desktop-amd64.iso.torrent";
const server = "ubuntu-24.04.5-live-server-amd64.iso.torrent";
const netinst = "debian-13.8.0-amd64-netinst.iso.torrent";
const anchor = (name: string) => '<a href="' + name + '">download</a>';

test("publisher results survive archive outage and accept only listed relative filenames", async () => {
  const calls: string[] = [];
  const found = await searchTorrents({ query: "Ubuntu Linux 24.04 LTS", type: "software" }, async (url, init) => {
    calls.push(String(url));
    if (String(url) !== ubuntu) return new Response(null, { status: 502 });
    assert.equal(init?.redirect, "error");
    return new Response([desktop, desktop, server, netinst, "../" + server, "https://invalid.example/" + desktop,
      desktop + "?redirect=bad", "ubuntu-22.04-desktop-amd64.iso.torrent", "install.exe"].map(anchor).join("") +
      '<a data-href="ubuntu-24.04.1-desktop-amd64.iso.torrent">x</a>');
  });
  assert.equal(calls.length, 2);
  assert.ok(calls.some(path => path.startsWith("https://archive.org/advancedsearch.php?")));
  assert.deepEqual(found.map(item => item.downloadUrl), [ubuntu + desktop, ubuntu + server]);
  assert.equal(found[0].id, "distro-ubuntu-24.04.5.1-desktop-amd64");
  assert.equal(found[0].license, "Publisher");
  assert.equal(found[0].sourceUrl, ubuntu);
});

test("publisher share link needs a current exact directory entry and never goes to Archive", async () => {
  const id = "distro-debian-13.8.0-amd64-netinst";
  const calls: string[] = [];
  const fetcher = async (url: Parameters<typeof fetch>[0]) => {
    calls.push(String(url));
    return new Response(anchor(netinst) + anchor(netinst));
  };
  const [item] = await searchTorrents({ item: id }, fetcher);
  assert.equal(item?.downloadUrl, debian + netinst);
  assert.equal(item?.type, "software");
  assert.deepEqual(await searchTorrents({ item: id.replace("13.8", "13.5") }, fetcher), []);
  assert.deepEqual(await searchTorrents({ item: "distro-../../bad" }, fetcher), []);
  assert.equal(await archiveTorrentById(id, fetcher), null);
  assert.deepEqual(calls, [debian, debian]);
});

test("Persian software search combines publisher and eligible Archive listings, other media stay scoped", async () => {
  const query = "دبیان";
  const metadata = { ...doc, title: query, mediatype: "software" };
  const calls: string[] = [];
  const fetcher = async (url: Parameters<typeof fetch>[0]) => {
    const path = String(url);
    calls.push(path);
    if (path === debian) return new Response(anchor(netinst));
    if (path.startsWith("https://archive.org/advancedsearch.php?")) return Response.json({ response: { docs: [metadata] } });
    return Response.json({ ...listing, metadata });
  };
  const items = await searchTorrents({ query, type: "all" }, fetcher);
  assert.deepEqual(items.map(item => item.id), ["distro-debian-13.8.0-amd64-netinst", doc.identifier]);
  calls.length = 0;
  assert.deepEqual(await searchTorrents({ query, type: "texts" }, fetcher), []);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].startsWith("https://archive.org/advancedsearch.php?"));
});

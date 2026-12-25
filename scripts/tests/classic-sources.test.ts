import assert from "node:assert/strict";
import test from "node:test";
import { findVodItem } from "../../lib/catalog";
import { applyClassicSource, classicSources } from "../../lib/classic-sources";
import { playableLinks } from "../../lib/link-labels";
import { validPublisherPlayer } from "../../lib/publisher-player";
import { readBookmarks, torrentHref } from "../../lib/torrent-saves";

test("reviewed films open their own verified full film source after normal catalog enrichment", async () => {
  const ids = new Set<string>(), urls = new Set<string>();
  let direct=0, publishers=0;
  for (const row of classicSources) {
    assert(!ids.has(row.id)); ids.add(row.id);
    const item = await findVodItem(row.id);
    assert.ok(item, row.id);
    assert.equal(item.imdbCode,row.id);
    const links=playableLinks(item.links,{ title:item.title, includeAlternateFiles:true });
    if (row.aparat || row.archiveId) {
      assert.equal(validPublisherPlayer(item.publisherPlayer)?.sourceUrl,row.source);
      assert.equal(item.publisherPlayer?.provider,row.aparat?"aparat":"archive");
      assert.equal(row.files.length,0);
      publishers++;
    } else {
      assert.ok(links.some(link=>row.files.some(f=>f.url===link.url)),row.id);
      assert.ok(row.seconds>=3600);
      assert.ok(row.license);
      for(const file of row.files) {
        assert.ok(file.bytes > 40 * 1024 * 1024 && Number.isFinite(Date.parse(file.checkedAt)));
        assert.equal(urls.has(file.url),false);
        urls.add(file.url);
        assert(item.links.some(link=>link.url===file.url));
        assert.ok(["upload.wikimedia.org","archive.org"].includes(new URL(file.url).hostname));
      }
      assert.equal(applyClassicSource(item).links.length,item.links.length);
      direct++;
    }
  }
  assert.equal(direct,27); assert.equal(publishers,57); assert.equal(urls.size,68);
  assert.equal(classicSources.filter(row=>row.archiveId).length,45);
});

test("shared bookmarks keep only safe resource identifiers or directory files",()=>{
  const id = "sample-filename";
  const external = "https://files.example.org/releases/demo.torrent";
  assert.deepEqual(readBookmarks(JSON.stringify([
    {id, title:"Film",url:"https://ignored.example"},
    {id:"dir-"+external, title:"External"},
    {id:"dir-javascript:alert(1)",title:"bad"},
    {id:"dir-https://localhost/bad.torrent",title:"bad"},
    {id:"../no",title:"unsafe"},
  ])),[{id,title:"Film"},{id:"dir-"+external,title:"External"}]);
  assert.deepEqual(readBookmarks("bad"),[]);
  assert.equal(torrentHref(id),"/torrents?item=sample-filename");
  assert.equal(torrentHref("dir-"+external),external);
});

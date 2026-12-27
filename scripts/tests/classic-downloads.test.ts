import test from "node:test";
import assert from "node:assert/strict";
import { classicVideoId, classicDownloadFiles, matchClassicVideo, classicWatchUploads } from "../../lib/classic-downloads";
import { loadOldIranianVodIndex } from "../../lib/vod-index";
import { archivePlayer, validPublisherPlayer } from "../../lib/publisher-player";
import { classicProviderPage } from "../../lib/classic-provider-pages";
import pages from "../../lib/data/classic-provider-pages.json";

test("YouTube paste recognizes single videos without accepting untrusted hosts", () => {
  const id="xKgu1zxVhDI";
  for (const url of [id,"https://youtu.be/"+id+"?si=123","https://www.youtube.com/watch?t=8&v="+id,
    "m.youtube.com/shorts/"+id,"https://www.youtube-nocookie.com/embed/"+id]) assert.equal(classicVideoId(url),id);
  for (const url of ["https://youtube.com.attacker.tld/watch?v="+id,"https://a@youtube.com/watch?v="+id,
    "https://youtu.be/"+id+"/test","https://youtube.com/watch?v="+id+"&v="+id,"https://youtube.com/playlist?list="+id,"file:///etc/passwd"]) {
    assert.equal(classicVideoId(url),null);
  }
});

test("publisher pages match distinct archive films without becoming direct downloads", async () => {
  const {items} = await loadOldIranianVodIndex();
  const ids = new Set(items.map(item => item.imdbCode));
  assert.equal(new Set(Object.values(pages)).size, Object.keys(pages).length);
  for (const [id, href] of Object.entries(pages)) {
    assert.ok(ids.has(id), id);
    assert.match(href, /^https:\/\/www\.imvbox\.com\/fa\/movies\/[a-z0-9-]+$/);
    assert.equal(classicProviderPage(id),href);
  }
  assert.equal(classicProviderPage("constructor"),undefined);
  assert.equal(classicProviderPage("old-iranian-1349002"),"https://www.imvbox.com/fa/movies/hassan-the-bald-hasan-kachal-1970");
  assert.deepEqual(classicDownloadFiles("old-iranian-1349002"),[]);
});

test("The Cow resolves from its catalog video ID and offers real source downloads",async()=>{
  const {items}=await loadOldIranianVodIndex();
  const match=matchClassicVideo(items,"xKgu1zxVhDI");
  assert.equal(match?.classic?.id,"old-iranian-1348046");
  const files=classicDownloadFiles(match!.classic!.id);
  assert.ok(files.length);
  for (const file of files) assert.match(file.href,/^https:\/\/upload\.wikimedia\.org\/.+\.webm\?download=1$/);
  assert.deepEqual(classicDownloadFiles("old-iranian-1352033"),[]);
  assert.equal(matchClassicVideo(items,"bogus000000"),null);
});

test("Internet Archive embeddings must have matching canonical addresses",()=>{
  const player={ ...archivePlayer("gheisar-1969")!,checkedAt:"2026-12-25" };
  assert.equal(validPublisherPlayer(player)?.embedUrl,"https://archive.org/embed/gheisar-1969");
  assert.equal(validPublisherPlayer({...player,sourceUrl:player.sourceUrl+"?spoof=1"}),null);
  assert.equal(validPublisherPlayer({...player,embedUrl:player.embedUrl+"2"}),null);
  for(const id of ["","../other","x/y","x?query","x%20y","x#y"])assert.equal(archivePlayer(id),null);
});

test("a pasted alternate stays selected only within its film's current uploads", async () => {
  const {items}=await loadOldIranianVodIndex();
  const match=matchClassicVideo(items,"iK_yr_i3LUQ");
  assert.equal(match?.item.imdbCode,"old-iranian-1357016");
  assert.equal(match?.upload?.videoId,"iK_yr_i3LUQ");
  const order=(requested?: unknown)=>classicWatchUploads(match!.item,requested)?.map(v=>v.videoId);
  assert.deepEqual(order("iK_yr_i3LUQ"),["iK_yr_i3LUQ","EghoLL-lMZQ"]);
  for(const requested of [undefined,"xKgu1zxVhDI",["iK_yr_i3LUQ"],"https://youtu.be/iK_yr_i3LUQ"]) {
    assert.deepEqual(order(requested),["EghoLL-lMZQ","iK_yr_i3LUQ"]);
  }
  const legacy=matchClassicVideo(items,"3dVo_8s1ICQ");
  assert.equal(legacy?.upload?.videoId,"6xIu9F-CkqE");
  assert.ok(!classicWatchUploads(legacy!.item,"3dVo_8s1ICQ")?.some(row => row.videoId === "3dVo_8s1ICQ"));
});

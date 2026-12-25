import test from "node:test";
import assert from "node:assert/strict";
import { classicVideoId, classicDownloadFiles, matchClassicVideo } from "../../lib/classic-downloads";
import { loadOldIranianVodIndex } from "../../lib/vod-index";
import { archivePlayer, validPublisherPlayer } from "../../lib/publisher-player";

test("YouTube paste recognizes single videos without accepting untrusted hosts", () => {
  const id="xKgu1zxVhDI";
  for (const url of [id,"https://youtu.be/"+id+"?si=123","https://www.youtube.com/watch?t=8&v="+id,
    "m.youtube.com/shorts/"+id,"https://www.youtube-nocookie.com/embed/"+id]) assert.equal(classicVideoId(url),id);
  for (const url of ["https://youtube.com.attacker.tld/watch?v="+id,"https://a@youtube.com/watch?v="+id,
    "https://youtu.be/"+id+"/test","https://youtube.com/watch?v="+id+"&v="+id,"https://youtube.com/playlist?list="+id,"file:///etc/passwd"]) {
    assert.equal(classicVideoId(url),null);
  }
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

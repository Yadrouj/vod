import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {unzipSync} from 'fflate';
import {loadVodSearchIndex,browseVodIndex} from '../../lib/vod-index';
import {matchVodSearch} from '../../lib/vod-search-match';
import {appSocketOrigins,APP_WEB_ORIGIN} from '../../lib/app-origin';
import staged from '../../lib/data/android-app-staged.json';
test('classic film names, original titles, Persian variants and actor/director filmographies use the complete real index',async()=>{
 const index=await loadVodSearchIndex();
 for(const query of ['دختر لر','دختر لُر','Dokhtar-e Lor','The Lor Girl'])assert.ok(matchVodSearch(index.items,query).items.some(i=>i.imdbCode==='tt0171236'),query);
 for(const query of ['بهروز وثوقی','بهروز وثوقي','Behrouz Vosoughi','Behrouz Vossoughi','مسعود کیمیایی','Masoud Kimiai','داریوش مهرجویی','Dariush Mehrjui']){
  const found=matchVodSearch(index.items,query);assert.ok(found.items.some(i=>i.id.startsWith('old-iranian-')),query);
  assert.ok(browseVodIndex(index,{q:query}).total>0,query+' browse');
 }
 for(const query of ['سوته دلان','Sooteh Delan','Sooteh-Delan'])assert.ok(matchVodSearch(index.items,query).items.some(i=>i.id==='old-iranian-1356044'),query);
 assert.ok(!matchVodSearch(index.items,'دختر لر').items.some(i=>i.title==="Miller's Girl"));
});
test('app alias is exact and does not widen an unrelated explicit socket policy',()=>{
 assert.deepEqual(appSocketOrigins('https://sarvnema.ir'),['https://sarvnema.ir',APP_WEB_ORIGIN]);
 assert.deepEqual(appSocketOrigins('https://other.example'),['https://other.example']);
 assert.ok(!appSocketOrigins('https://sarvnema.ir').includes('https://evil.zambeel.ir'));
});
test('staged app builds match checksums and include the new trusted HTTPS origin without signing material',()=>{
 for(const release of Object.values(staged.editions)){
  const bytes=readFileSync('public'+new URL(release.url).pathname);
  assert.equal(bytes.length,release.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),release.sha256);
  const dex=Buffer.from(unzipSync(bytes)['classes.dex']);
  assert.ok(dex.includes(Buffer.from(APP_WEB_ORIGIN)));assert.doesNotMatch(bytes.toString('latin1'),/BEGIN PRIVATE KEY|\.keystore/);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DONYAYE_ARCHIVE_URL } from '../../lib/donyaye-link-updates.mjs';
import { publishedDonyayeUrl } from '../../lib/donyaye-publisher.mjs';
import { restorePublishedFiles } from '../restore-donyaye-files.mjs';

const id='tt3707104';
const old='https://dls4.varzeshha3-uploader.top';
const host='dls4.hospital-fooriapi.icu';
const name='/DonyayeSerial/movies/2016/tt3707104/SoftSub/Mine.720p.mkv';
const ep='/DonyayeSerial/series/Show/Soft.Sub/S01/720p/Show.S01E02.mkv';
const html = body => new Response(body,{headers:{'content-type':'application/xhtml+xml'}});
const get=async file=>JSON.parse(await readFile(file,'utf8'));
async function fixture(t, items,entries={}) {
  const dir=await mkdtemp(join(tmpdir(),'sn-listed-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'index.json'),catalog=join(dir,'catalog.json'),cache=join(dir,'cache.json');
  const index={version:1,sourceUrl:DONYAYE_ARCHIVE_URL,deliveryCheck:{hosts:[host]},entries};
  await writeFile(file,JSON.stringify(index));
  await writeFile(catalog,JSON.stringify({totalTitles:items.length,items}));
  const run=(fetchImpl,extra)=>restorePublishedFiles({file,catalog,cache,fetchImpl,wait:async()=>{},...extra});
  return {file,index,run};
}

test('uses a direct directory listing with exact case, episode and disk prefix, reuses observed file', async t=>{
  const urls=[name,name.replace('720p','1080p'),ep,ep.replace('E02','E03'),ep.replace('S01E02','S02E01')];
  const {file,run}=await fixture(t,[{imdbCode:id,links:urls.map(key=>({url:old+'/dl8'+key}))}]);
  const r=await run(async (url,options)=>{
    assert.equal(options.redirect,'manual');
    assert.ok(url.startsWith('https://'+host+'/dl8/DonyayeSerial/'));
    return html('<a href="Mine.720p.mkv">file</a><a href="../Mine.1080p.mkv">wrong</a>'+
      '<a href="Show.S01E02.mkv">file</a><a href="Show.S02E01.mkv">wrong</a>'+
      '<script>"<a href=\'Show.S01E03.mkv\'>"</script>');
  });
  assert.equal(r.directories,2);
  assert.equal(r.added,2);
  const index=await get(file);
  for(const key of [name,ep])assert.equal(publishedDonyayeUrl(old+'/dl8'+key,index,id),'https://'+host+'/dl8'+key);
  assert.equal(index.entries[urls[1]],undefined);
  const cached=await run(()=>assert.fail('unexpected request'));
  assert.equal(cached.requested,0);
  assert.equal(cached.added,2);
});

test('conflicts, ambiguous ownership, unknown shards, escapes, credentials and season mismatches do not trigger requests',async t=>{
  const {run}=await fixture(t,[
    {imdbCode:id,links:[old+name,old+ep,old.replace('dls4','dls2')+ep.replace('E02','E03'),old+ep+'?x=1',old+ep.replace('Show/','Show%2f/'),old.replace('dls4','user@dls4')+ep,old+ep.replace('S01E02','S02E01')].map(url=>({url}))},
    {imdbCode:'tt9876543',links:[{url:old+ep},{url:old+name.replace('720p','480p')}]}
  ],{[name]:null});
  const result=await run(()=>assert.fail('unexpected network call'));
  assert.equal(result.requested,0);
  assert.equal(result.ambiguous,1);
});

test('a throttled response or concurrent update preserves the previous index',async t=>{
  const {run,file,index}=await fixture(t,[{imdbCode:id,links:[{url:old+name}]}]);
  await assert.rejects(run(async()=>new Response('',{status:429})),/No publisher/);
  assert.deepEqual(await get(file),index);
  const newer={...index,tag:'changed'};
  await assert.rejects(run(async()=>{await writeFile(file,JSON.stringify(newer));return html('<a href="Mine.720p.mkv">x</a>')}),/changed/);
  assert.deepEqual(await get(file),newer);
});

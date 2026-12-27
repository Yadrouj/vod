import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DONYAYE_ARCHIVE_URL, DONYAYE_PREVIOUS_ARCHIVE_URL} from '../../lib/donyaye-link-updates.mjs';
import {publisherIndex, publishedDonyayeUrl, applyPublisherIndex, applyDonyayeSources, resolvePublishedDownload} from '../../lib/donyaye-publisher.mjs';
import {verifyPublisherDeliveries} from '../build-donyaye-publisher.mjs';
const host = 'https://dls4.farsi-servicesapi.icu';
const old = 'https://dls3.aparatchi-dlcenter.top';
const id = 'tt3707104';
const movie = '/DonyayeSerial/movies/2016/tt3707104/SoftSub/Mine.720p.mkv';
const folder = '/DonyayeSerial/series/Show.Title/SoftSub/S02/720p.WEB-DL';
const episode = '/Show.Title.S02E13.mkv';
const listing = { imdbCode:id, links:[{url:host+movie},{url:host+folder}] };
const index = publisherIndex({sourceUrl:DONYAYE_ARCHIVE_URL,items:[listing]});
const current = 'https://dls4.hospital-fooriapi.icu';

function priorIndex() {
  const items = [listing];
  for (const shard of ['', '2', '3', '4', '5', '6', '7', '9']) {
    const imdbCode = 'tt940000' + (shard || '0');
    const base = 'https://dls' + shard + '.farsi-servicesapi.icu/dl8/DonyayeSerial/movie4/' + imdbCode + '/';
    const links = [1,2,3,4].map(n => ({url: base + 'Title.' + n + '.mkv'}));
    items.push({imdbCode, links});
  }
  return {...publisherIndex({sourceUrl:DONYAYE_PREVIOUS_ARCHIVE_URL,items}), sourceUrl:DONYAYE_PREVIOUS_ARCHIVE_URL};
}

test('bounded host checks migrate exact published files and previously expanded series paths on all eight shards', async () => {
  const prior = priorIndex();
  const calls = [];
  const updated = await verifyPublisherDeliveries(prior, async (url, opts) => {
    assert.equal(opts.requireRange,true);
    assert.match(url, /^https:\/\/dls[2345679]?\.hospital-fooriapi\.icu\//);
    calls.push(url);
    return {state:'verified',finalUrl:url};
  });
  assert.equal(calls.length, 8);
  assert.ok(calls.includes(current+movie));
  assert.equal(updated.deliveryCheck.migrated,34);
  assert.equal(prior.entries[movie][1], host+movie);
  assert.equal(publishedDonyayeUrl(old+movie,updated,id),current+movie);
  assert.equal(publishedDonyayeUrl(host+folder+episode,updated,id),current+folder+episode);
  assert.equal(publishedDonyayeUrl(current+movie,prior,id),current+movie);
  assert.equal(publishedDonyayeUrl(host+movie+'?token=a',updated,id),host+movie+'?token=a');
  assert.equal(publishedDonyayeUrl(old+folder+episode,updated,'tt7654321'),old+folder+episode);
  const key = '/DonyayeSerial/movie4/tt9400009/Title.4.mkv';
  assert.equal(updated.entries[key][1],'https://dls9.hospital-fooriapi.icu/dl8'+key);
});

test('failed shards, redirected probes and incomplete inputs cannot authorize a move', async () => {
  const prior = priorIndex();
  let probes = 0;
  await assert.rejects(verifyPublisherDeliveries(prior,async url => {
    probes++;
    return {state:'verified',finalUrl:url.replace('dls4.', 'dls2.')};
  }),/failed for dls4/);
  assert.equal(probes,10);
  assert.equal(prior.entries[movie][1],host+movie);
  await assert.rejects(verifyPublisherDeliveries(index,async () => assert.fail()),/Incomplete/);
  const mapped = await verifyPublisherDeliveries(prior,async url =>
    url === current+movie ? {state:'missing'} : {state:'verified',finalUrl:url});
  assert.equal(publishedDonyayeUrl(old+movie,mapped,id),host+movie);
  assert.equal(mapped.deliveryCheck.missingSamples,1);
});

test('new sources supersede old checks and downloads, while a confirmed missing target retains the old address', () => {
  const mixed = publisherIndex({sourceUrl:DONYAYE_ARCHIVE_URL,items:[
    {...listing,links:[...listing.links,{url:current+movie},{url:current+folder}]},
  ]});
  const item = {imdbCode:id,links:[{url:host+movie}],f2myExtraLinks:[{url:old+folder+episode}]};
  const missing = url => ({version:1,items:{[id]:{checks:[{url,state:'missing',checkedAt:new Date().toISOString()}]}}});
  const updated = applyDonyayeSources(item,mixed,missing(host+movie));
  assert.equal(updated.links[0].url,current+movie);
  assert.equal(updated.links[0].sourceOriginalUrl,host+movie);
  assert.equal(updated.f2myExtraLinks[0].url,current+folder+episode);
  assert.equal(resolvePublishedDownload(host+movie,mixed,missing(host+movie)),current+movie);
  assert.equal(resolvePublishedDownload(old+folder+episode,mixed),current+folder+episode);
  assert.equal(resolvePublishedDownload(host+movie,mixed,missing(current+movie)),host+movie);
  assert.equal(applyDonyayeSources(item,mixed,missing(current+movie)).links[0].url,host+movie);
  assert.equal(resolvePublishedDownload(old+movie.replace('720p','480p'),mixed),old+movie.replace('720p','480p'));
});

test('current publisher index maps only exact files for the same IMDb title',()=>{
  const url=old+movie;
  assert.equal(publishedDonyayeUrl(url,index,id),host+movie);
  assert.equal(publishedDonyayeUrl(url,index,'tt7654321'),url);
  assert.equal(publishedDonyayeUrl(url+'?sig=sample',index,id),url+'?sig=sample');
  for (const value of [url.replace('Mine','mine'), url.replace('720p','1080p'), 'https://example.org'+movie,
    old+'/different'+movie, old+'/different/%2e%2e'+movie, url+'#fragment', url+'?']) {
    assert.equal(publishedDonyayeUrl(value,index,id),value);
  }
  const item={imdbCode:id,links:[{url,quality:'720p',verifiedAt:'old'}]};
  const changed=applyPublisherIndex(item,index);
  assert.equal(changed.links[0].url,host+movie);
  assert.equal(changed.links[0].sourceOriginalUrl,url);
  assert.equal(changed.links[0].verifiedAt,undefined);
  assert.equal(item.links[0].url,url);
  const updates={items:{[id]:{checks:[{url:host+movie,state:'missing',checkedAt:new Date().toISOString()}]}}};
  assert.equal(applyPublisherIndex(item,index,updates).links[0].url,url);
});
test('a direct episode must match its season, folder, and unique publisher identity',()=>{
  const url=old+folder+episode;
  assert.equal(publishedDonyayeUrl(url,index,id),host+folder+episode);
  for (const number of ['S02E03E04','S02.E11','S02E04a','S02E04P01']) {
    const suffix = folder + episode.replace('S02E13',number);
    assert.equal(publishedDonyayeUrl(old+suffix,index,id),host+suffix);
  }
  for(const u of [url.replace('S02E13','S01E13'), url.replace('S02E13','S02E14Extra'), url.replace('S02E13','trailer'), url.replace('720p','1080p')]) {
    assert.equal(publishedDonyayeUrl(u,index,id),u);
  }
  const ambiguous=publisherIndex({sourceUrl:DONYAYE_ARCHIVE_URL,items:[listing,{...listing,imdbCode:'tt8400345'}]});
  assert.equal(publishedDonyayeUrl(url,ambiguous,id),url);
  assert.throws(()=>publisherIndex({sourceUrl:'https://example.com',items:[listing]}));
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DONYAYE_ARCHIVE_URL} from '../../lib/donyaye-link-updates.mjs';
import {publisherIndex, publishedDonyayeUrl, applyPublisherIndex} from '../../lib/donyaye-publisher.mjs';
const host = 'https://dls4.farsi-servicesapi.icu';
const old = 'https://dls3.aparatchi-dlcenter.top';
const id = 'tt3707104';
const movie = '/DonyayeSerial/movies/2016/tt3707104/SoftSub/Mine.720p.mkv';
const folder = '/DonyayeSerial/series/Show.Title/SoftSub/S02/720p.WEB-DL';
const episode = '/Show.Title.S02E13.mkv';
const listing = { imdbCode:id, links:[{url:host+movie},{url:host+folder}] };
const index = publisherIndex({sourceUrl:DONYAYE_ARCHIVE_URL,items:[listing]});

test('current publisher index maps only exact files for the same IMDb title',()=>{
  const url=old+movie;
  assert.equal(publishedDonyayeUrl(url,index,id),host+movie);
  assert.equal(publishedDonyayeUrl(url,index,'tt7654321'),url);
  assert.equal(publishedDonyayeUrl(url+'?sig=sample',index,id),url+'?sig=sample');
  for (const value of [url.replace('Mine','mine'), url.replace('720p','1080p'), 'https://example.org'+movie]) {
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

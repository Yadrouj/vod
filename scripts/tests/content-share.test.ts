import test from 'node:test';
import assert from 'node:assert/strict';
import {contentSharePath,contentShareUrl,contentShareImage,socialShareLinks} from '../../lib/content-share';
import {HTML_METADATA_BOTS} from '../../lib/crawler-policy';
import {parseJavidan} from '../import-mostafa-javidan.mjs';
import {readFileSync} from 'node:fs';
import {projectMusic,musicSuggestionReader} from '../../lib/music-suggest';
test('stable public shares preserve real episodes but never raw source URLs or private origins',()=>{
  assert.equal(contentShareUrl('video','tt1442437',{season:1,episode:2}),'https://sarvnema.ir/s/video/tt1442437?season=1&episode=2');
  assert.equal(contentSharePath('music','track-1',{season:1,episode:2}),'/s/music/track-1');
  assert.equal(contentSharePath('video','tt1',{season:NaN,episode:-1}),'/s/video/tt1');
  for(const id of ['../secret','a?resume=https://cdn.test/movie.mkv','//evil.test',''])
    assert.throws(()=>contentShareUrl('video',id));
  assert.equal(contentShareImage('music','track-1'),'https://sarvnema.ir/api/share-image/music/track-1');
  const url=contentShareUrl('music','track-1');
  const links=socialShareLinks(url,'Title & name');
  assert.equal(links.length,5);
  for(const s of links)assert.ok([...new URL(s.href).searchParams.values()].some(v=>v.includes(url)));
  assert.throws(()=>socialShareLinks('https://evil.test/s/music/1','Title'));
});
test('major preview crawlers receive head metadata without executing JavaScript',()=>{
  for(const bot of ['TelegramBot (like TwitterBot)','WhatsApp','facebookexternalhit','Twitterbot','LinkedInBot','Discordbot'])assert.ok(HTML_METADATA_BOTS.test(bot));
});
test('singer parser deduplicates published audio and strips promotional words, never guesses filenames',()=>{
  const url='https://dl.musictag.ir/tracks/Darvish%20Mostafa%20Javidan%20-%20128.mp3';
  const html='«🔸آهنگ پرطرفدار عشق باصدای درویش مصطفی جاویدان🔸»<a href="'+url+'">download</a><a href="'+url+'">again</a>';
  const rows=parseJavidan(html);assert.equal(rows.length,1);assert.equal(rows[0].title,'عشق');assert.equal(rows[0].publishedAt,null);
  assert.equal(rows[0].sources[0].url,url);assert.equal(rows[0].artist.slug,'mostafa-javidan');
  assert.equal(parseJavidan('«بی‌نام»<a href="https://other.test/song.mp3">download</a>').length,0);
});
test('verified singer bundle has a consistent profile and original publisher links',()=>{
  const b=JSON.parse(readFileSync('lib/data/mostafa-javidan.json','utf8'));
  assert.ok(b.tracks.length>=1);
  for(const t of b.tracks){
    assert.equal(t.artist.slug,'mostafa-javidan');
    assert.ok(t.sources.every((s:{available:boolean;checkedAt:string;sourcePageUrl:string})=>s.available===true&&!!s.checkedAt&&s.sourcePageUrl==='https://musictag.ir/details/23363/'));
    assert.doesNotMatch(t.title,/باصدای|بانوای|دانلود آهنگ/);
  }
});
test('the singer is discoverable under Persian, English and Darvish aliases',()=>{
  const b=JSON.parse(readFileSync('lib/data/mostafa-javidan.json','utf8'));
  const search=musicSuggestionReader(projectMusic({tracks:b.tracks,artists:b.artists},'test'));
  for(const query of ['مصطفی جاویدان','Mostafa Javidan','Mustafa Javidan','درویش جاویدان']){
    const result=search(query,12,true);
    assert.ok(result.items.length>0,query);
    assert.ok(result.artists.some(a=>a.href==='/music/artists/mostafa-javidan'),query);
  }
});

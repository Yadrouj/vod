import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJenabCollection, parseMusicdelLori, collectionSeeds } from '../import-regional-music.mjs';

test('each collection item keeps its own title/performer and exact publisher URLs', () => {
  const html = '<img data-src="https://www.jenab-music.com/wp-content/uploads/cover.jpg">' +
    '<div class="track thisTrack"><b class="divStrong">خواننده - عنوان آهنگ</b><a class="playLink" href="https://sv.jenab-music.com/one.mp3">128</a><a class="playLink" href="https://sv.jenab-music.com/one.mp3">320</a></div>' +
    '<div class="track thisTrack"><b>خواننده دوم - آهنگ دوم</b><a class="playLink" href="https://sv.jenab-music.com/two.mp3">320</a></div><audio></audio>';
  const result = parseJenabCollection(html, collectionSeeds[0]);
  assert.equal(result.tracks.length, 2);
  assert.equal(result.tracks[0].artist, 'خواننده');
  assert.equal(result.tracks[0].title, 'عنوان آهنگ');
  assert.equal(result.tracks[0].sources.length, 1);
  assert.equal(result.tracks[0].sources[0].quality, null, 'a single file labelled twice is NOT two verified qualities');
  assert.equal(result.tracks[1].sources[0].quality, '320 kbps');
  assert.equal(result.coverUrl, 'https://www.jenab-music.com/wp-content/uploads/cover.jpg');
});

test('sidebar links, unsafe hosts, unknown performers and non-public recordings are not imported', () => {
  const result = parseJenabCollection('<div class="track thisTrack"><b>ریمیکس بدون خواننده مشخص</b><a class="playLink" href="https://sv.jenab-music.com/mix.mp3">128</a></div><div class="track thisTrack"><b>هنرمند - عنوان</b><a href="https://sv.jenab-music.com/one.mp3">sidebar</a><a class="playLink" href="http://127.0.0.1/secret.mp3">320</a><a class="playLink" href="https://user:pass@sv.jenab-music.com/secret.mp3">128</a></div><audio>', collectionSeeds[0]);
  assert.equal(result.tracks.length, 0);
  assert.equal(result.skipped.length, 1);
});

test('Musicdel list extraction links only the two actual qualities of this recording', () => {
  const button = '<button class="mdh-play" data-src="https://dl.musicdel.ir/Music/Song-128.mp3" data-t="ترانه" data-a="خواننده" data-img="https://musicdel.ir/cover.jpg" data-url="https://musicdel.ir/single-tracks/123/">play</button>';
  const html = button + '<a href="https://dl.musicdel.ir/Music/Song.mp3">320</a><a href="https://dl.musicdel.ir/Music/Other.mp3">unrelated</a>' + button;
  const result = parseMusicdelLori(html);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].sources.map(s => s.quality), ['128 kbps', '320 kbps']);
  assert.equal(result[0].sourceUrl, 'https://musicdel.ir/single-tracks/123/');
});

test('AI source groups are labelled synthetic rather than new originals', () => {
  const result = parseJenabCollection('<div class="track thisTrack"><b>خواننده - نام اثر</b><a class="playLink" href="https://sv.jenab-music.com/one.mp3">320</a></div><audio>', collectionSeeds.find(s => s.key === 'ai'));
  assert.equal(result.tracks[0].ai, true);
});

test('generic vocal descriptions are not invented artist profiles', () => {
  const html = '<button data-src="https://dl.musicdel.ir/song.mp3" data-t="ترانه" data-a="با صدای مرد" data-url="https://musicdel.ir/single-tracks/123/">';
  assert.deepEqual(parseMusicdelLori(html), []);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mergeCurrentVideoRelease} from '../../lib/current-video-release';
import {sourceLinkExpiry} from '../../lib/alternative-source-links.mjs';
import {applyCurrentMusicReleases} from '../../lib/current-music-release';
import type {VideoReleaseBundle} from '../../lib/bundled-video-release';
import type {MusicReleaseBundle} from '../../lib/bundled-music-release';
import type {MusicIndex} from '../../lib/music-types';
const video=JSON.parse(readFileSync('lib/data/media-refresh-2026-12-04-vod.json','utf8')) as VideoReleaseBundle;
const music=JSON.parse(readFileSync('lib/data/media-refresh-2026-12-04-music.json','utf8')) as MusicReleaseBundle;
test('dated video delta is playable at observation; expired signatures never become permanent',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(video.observedAt)});
  for(const i of video.items)assert.ok(mergeCurrentVideoRelease(null,i.imdbCode||i.id)?.links.length);
  t.mock.timers.setTime(Date.parse(video.observedAt)+7*86400000);
  for(const i of video.items)assert.ok(mergeCurrentVideoRelease(null,i.imdbCode||i.id)?.links.every(l=>sourceLinkExpiry(l)>Date.now()));
  assert.equal(mergeCurrentVideoRelease(null,'tt33184638'),null);
});
test('reviewed music releases resolve in the actual index and carry verified audio or video sources',()=>{
  const index=applyCurrentMusicReleases({tracks:[],artists:[],categories:[],updatedAt:''} as unknown as MusicIndex);
  for(const t of music.tracks){
    assert.ok(index.tracks.some(i=>i.id===t.id||i.idAliases?.includes(t.id)));
    assert.ok(t.sources.length>0&&t.sources.every(s=>s.available===true&&s.checkedAt));
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mergeCurrentVideoRelease,applyCurrentVideoReleaseIndex} from '../../lib/current-video-release';
import {applyCurrentMusicReleases} from '../../lib/current-music-release';
import {musicSourceStamp} from '../../lib/music-suggest';
import type {VodCatalogIndex} from '../../lib/types';
import type {MusicIndex} from '../../lib/music-types';
const video=JSON.parse(readFileSync('lib/data/media-refresh-2026-12-02-vod.json','utf8'));
const music=JSON.parse(readFileSync('lib/data/media-refresh-2026-12-02-music.json','utf8'));

test('new release overlays contain actual media files, never archive folder indexes',()=>{
  for(const item of video.items) for(const link of item.links)
    assert.match(new URL(link.url).pathname,/\.(?:mkv|mp4|m4v|webm|avi|mov|wmv|ts|m3u8|mpd)$/i,item.imdbCode);
});

test('prebuilt music suggestions become stale when the current checked release changes',async()=>{
  assert.ok((await musicSourceStamp()).includes(music.observedAt));
});

test('December video updates expose every new reviewed title at publication without losing old data or takedowns',t=>{
  // This is a historical snapshot with short-lived publisher signatures.
  t.mock.timers.enable({apis:['Date'],now:new Date(video.observedAt)});
  for(const id of video.newTitleIds){const item=mergeCurrentVideoRelease(null,id);assert.ok(item,id);assert.ok(item.links.length>0,id);}
  assert.equal(mergeCurrentVideoRelease(null,'tt33184638'),null);
  const empty={items:[],sections:[],totalTitles:0,generatedAt:'2026-11-01T00:00:00Z'} as unknown as VodCatalogIndex;
  const current=applyCurrentVideoReleaseIndex(empty),again=applyCurrentVideoReleaseIndex(current);
  assert.equal(new Set(current.items.map(i=>i.imdbCode)).size,current.items.length);
  assert.equal(again.items.length,current.items.length);
  assert.ok(current.items.every(i=>!('links' in i)));
  assert.ok(video.newTitleIds.every((id:string)=>current.items.some(i=>i.imdbCode===id)));
});

test('December songs are media-prefix checked and all old regional track IDs stay reachable',()=>{
  const empty={version:1,tracks:[],artists:[],categories:[],updatedAt:'2026-11-01T00:00:00Z'} as unknown as MusicIndex;
  const current=applyCurrentMusicReleases(empty),again=applyCurrentMusicReleases(current);
  const ids=new Set(current.tracks.flatMap(t=>[t.id,...(t.idAliases||[])]));
  const oldRegional=JSON.parse(readFileSync('lib/data/regional-music-collections.json','utf8'));
  for(const t of oldRegional.tracks)assert.ok(ids.has(t.id),'older regional ID '+t.id);
  for(const id of music.newTrackIds)assert.ok(ids.has(id),'new music '+id);
  for(const t of music.tracks)assert.ok(t.sources.length&&t.sources.every((s:{available:boolean;verification:string;checkedAt:string})=>s.available===true&&s.verification==='media-prefix-v1'&&Number.isFinite(Date.parse(s.checkedAt))));
  assert.equal(again.tracks.length,current.tracks.length);
  for(const id of music.newTrackIds){const track=current.tracks.find(t=>t.id===id||t.idAliases?.includes(id))!;for(const a of track.artists)assert.ok(current.artists.find(p=>p.slug===a.slug)?.trackIds.includes(track.id));}
});

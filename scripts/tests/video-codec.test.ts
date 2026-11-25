import test from 'node:test';
import assert from 'node:assert/strict';
import {videoCodecHint,unsupportedVideoCodec,missingVideoFrames} from '../../lib/video-codec';
import {compatibleMediaIndex} from '../../lib/media-compatibility';
import {nextPlaybackRecovery,playbackFailureText} from '../../lib/playback-help';
import type {VodLink} from '../../lib/types';

const source=(file:string,quality='1080p',changes:Partial<VodLink>={}):VodLink=>({url:'https://cdn.test/'+file,
  label:'SoftSub',group:'SoftSub',quality,release:null,size:null,season:1,episode:5,...changes});
const bad=source('Modern.Family.S01E05.1080p.x265.10bit.mkv');
const good=source('Modern.Family.S01E05.720p.x264.mkv','720p');
const noHevc={canPlayType:(type:string)=>type.includes('hvc1')?'':'probably' as CanPlayTypeResult};

test('codec hints include filename, encoded paths and release, not tokens or misleading labels',()=>{
  assert.equal(videoCodecHint(bad).label,'HEVC / H.265 · 10-bit');
  assert.equal(videoCodecHint(source('Film.H.265.10-bit.mp4')).hevc,true);
  assert.equal(videoCodecHint(source('Film.mp4?token=x265')).hevc,false);
  assert.equal(videoCodecHint(source('1080p.mp4',undefined,{release:'HEVC 10bit'})).tenBit,true);
  assert.equal(videoCodecHint(good).penalty,0);
});

test('negative HEVC capability selects H264 on every browser, same episode and subtitle edition only',()=>{
  const other=source('Modern.Family.S01E06.x264.mp4','1080p',{episode:6});
  const dub=source('Modern.Family.S01E05.dubbed.mp4','1080p',{group:'Dubbed'});
  const sources=[bad,other,dub,good];
  for(const ua of ['Chrome/140','Firefox/140','AppleWebKit Safari/605'])assert.equal(compatibleMediaIndex(sources,0,noHevc,ua),3);
  assert.equal(compatibleMediaIndex(sources.slice(0,3),0,noHevc,'Chrome/140'),0);
  assert.equal(compatibleMediaIndex([bad,good],0,{canPlayType:()=> 'probably'},'Chrome/140'),0,'positive capability is not treated as a decode guarantee');
});

test('prefer a compatible 1080 version before downgrading to 720, retain original source objects',()=>{
  const h264=source('Film.S01E05.1080p.x264.mp4');
  const list=[bad,good,h264];
  assert.equal(compatibleMediaIndex(list,0,noHevc,'Chrome/140'),2);
  assert.equal(list[0],bad);
  assert.equal(unsupportedVideoCodec(bad,null),false);
});

test('decode recovery never retries the same codec on another mirror, changes episode or switches dubbing',()=>{
  const duplicate=source('Another.Mirror.1080p.x265.10bit.mkv');
  const dub=source('Dub.1080p.x264.mp4','1080p',{group:'Dubbed'});
  const other=source('S01E06.mp4','1080p',{episode:6});
  const h264=source('1080p.x264.mp4');
  assert.equal(nextPlaybackRecovery(bad,[bad,duplicate,dub,other,good,h264],new Set([bad.url]),3)?.link,h264);
  assert.equal(nextPlaybackRecovery(bad,[bad,duplicate,dub,other],new Set([bad.url]),3),undefined);
  assert.equal(nextPlaybackRecovery(bad,[bad,good],new Set([bad.url,good.url]),3),undefined);
});

test('audio-only and frozen video are detected after real progress; black scenes and slow startup are not',()=>{
  const sample={wallMs:4000,advancedSeconds:3,width:0,height:0,framesAdvanced:0};
  assert.equal(missingVideoFrames(sample),true);
  assert.equal(missingVideoFrames({...sample,wallMs:1000}),false);
  assert.equal(missingVideoFrames({...sample,advancedSeconds:0}),false);
  assert.equal(missingVideoFrames({...sample,width:1920,height:1080,framesAdvanced:100}),false);
  assert.equal(missingVideoFrames({...sample,width:1920,height:1080,wallMs:8000}),true);
  assert.equal(missingVideoFrames({...sample,width:1920,height:1080,wallMs:8000,framesAdvanced:null}),false);
  assert.doesNotMatch(playbackFailureText(3,true),/VPN|خاموش/);
});

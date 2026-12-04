import assert from 'node:assert/strict';
import test from 'node:test';
import {attachMusicLockScreen} from '../../lib/music-lock-screen';

test('OS state and seek position follow audio without restarting on screen lock or after a user pause',()=>{
  const player=Object.assign(new EventTarget(),{paused:true,ended:false,duration:120,currentTime:8,playbackRate:1});
  let position: MediaPositionState | undefined;
  const device={mediaSession:{playbackState:'none',setPositionState:(v?:MediaPositionState)=>{position=v;}},audioSession:{type:'auto'}};
  const detach=attachMusicLockScreen(player as unknown as HTMLMediaElement,device as unknown as Navigator);
  player.paused=false;player.dispatchEvent(new Event('playing'));
  assert.equal(device.mediaSession.playbackState,'playing');assert.equal(device.audioSession.type,'playback');
  player.currentTime=95;player.dispatchEvent(new Event('seeked'));assert.equal(position?.position,95);
  player.paused=true;player.dispatchEvent(new Event('pause'));assert.equal(device.mediaSession.playbackState,'paused');
  detach();assert.equal(device.audioSession.type,'auto');assert.equal(device.mediaSession.playbackState,'none');assert.equal(position,undefined);
});

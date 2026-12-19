import assert from 'node:assert/strict';
import test, {type TestContext} from 'node:test';
import {beatRatio, crossfade, gains, loopTarget, mixTiming, mixTracks, mixWindow, neutralMixer, type LiveMixer, type Mix} from '../../lib/music-automix';
import {estimateBeatGrid} from '../../lib/music-dj-audio';
import type {MusicTrack} from '../../lib/music-types';

class Deck extends EventTarget {
  duration = 180;
  currentTime = 0;
  volume = .9;
  muted = false;
  playbackRate = 1;
  preservesPitch = true;
  paused = true;
  ended = false;
  seeking = false;
  error: MediaError | null = null;
  readyState = 4;
  plays = 0;
  playResult: (()=>Promise<void>) | null = null;
  play() {
    this.plays += 1;
    if (this.playResult) return this.playResult();
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.emit('pause');
  }
  emit(type: string) { this.dispatchEvent(new Event(type)); }
}

async function flush() { await Promise.resolve(); await Promise.resolve(); }

function setup(t: TestContext, startAfter?: number | null, seconds = 6, options: NonNullable<Parameters<typeof crossfade>[5]> = {}) {
  t.mock.timers.enable({apis:['setInterval']});
  const outgoing = new Deck(), incoming = new Deck();
  outgoing.paused = false;
  const controls = {volume:.9,muted:false,rate:1,toneShift:false};
  let completed = 0, promoted = false;
  const dispose = crossfade(outgoing as unknown as HTMLMediaElement, incoming as unknown as HTMLAudioElement,
    seconds, ()=>controls, ()=>promoted,
    {...options,startAfter,onComplete:()=>{completed += 1; promoted = true; outgoing.pause();}});
  t.after(dispose);
  const at = async (position: number, incomingPosition = incoming.currentTime) => {
    outgoing.currentTime = position;
    incoming.currentTime = incomingPosition;
    outgoing.emit('timeupdate');
    await flush();
  };
  return {outgoing,incoming,controls,at,dispose,completed:()=>completed};
}

test('existing Mix selections remain compatible, ordered and deduplicated', () => {
  const tracks = [{id:'a'},{id:'b'}] as MusicTrack[];
  const mix: Mix = {ids:['b','a','missing','b'],seconds:6};
  assert.deepEqual(mixTracks(tracks,mix).map(t=>t.id),['b','a']);
  assert.deepEqual(mixTracks(tracks,{...mix,startAfter:30}).map(t=>t.id),['b','a']);
  for (const progress of [-1,0,.25,.5,1,2]) assert.ok(Math.abs(Math.hypot(...gains(progress,.9))-.9)<1e-10);
});

test('mix timing separates the start timer from the overlap and clamps to measured lengths', () => {
  assert.deepEqual(mixTiming(180,6),{start:174,seconds:6});
  assert.deepEqual(mixTiming(180,6,null),{start:174,seconds:6});
  assert.deepEqual(mixTiming(180,6,30),{start:30,seconds:6});
  assert.deepEqual(mixTiming(12,10,3600),{start:9,seconds:3});
  assert.deepEqual(mixTiming(180,10,30,12),{start:30,seconds:4});
  assert.deepEqual(mixTiming(180,6,-3),mixTiming(180,6));
  for (const duration of [0,-1,NaN,Infinity]) assert.equal(mixTiming(duration,6,30),null);
});

test('explicit mix out, cue, beat grid and short tracks produce bounded timing', () => {
  assert.deepEqual(mixWindow(180,120,6,{startAfter:10,finishAt:24,cueIn:7}),{start:10,end:24,seconds:14,cue:7,ratio:1});
  const grid={outgoing:{bpm:120,offset:.25},incoming:{bpm:115,offset:.3}};
  const timing=mixWindow(180,120,6,{startAfter:10,finishAt:24,cueIn:7},grid)!;
  assert.equal(timing.start,10.25);
  assert.equal(timing.end,24);
  assert.ok(timing.cue >= 7 && timing.cue < 7.6);
  assert.equal(timing.ratio,120/115);
  assert.equal(beatRatio({bpm:120,offset:0},{bpm:60,offset:0}),1);
  assert.equal(beatRatio({bpm:160,offset:0},{bpm:105,offset:0}),1);
  const short=mixWindow(12,3,6,{startAfter:30,finishAt:36,cueIn:400})!;
  assert.equal(short.end,12);
  assert.equal(short.cue,2);
  assert.deepEqual(gains(.25,.8,'linear').map(v=>Number(v.toFixed(3))),[.6,.2]);
  assert.ok(gains(.25,.8,'smooth')[1] < gains(.25,.8)[1]);
});

test('live fader trims both decks, and taking it to B promotes the cued deck', async t => {
  let live:LiveMixer={...neutralMixer,a:{...neutralMixer.a,level:.8},b:{...neutralMixer.b,level:.5},fader:.5};
  const {outgoing,incoming,at,completed}=setup(t,20,6,{cueIn:3,curve:'linear',live:()=>live});
  await at(15);
  assert.equal(incoming.currentTime,3);
  await at(20);
  await at(21,4);
  assert.ok(Math.abs(outgoing.volume-.36)<1e-10);
  assert.ok(Math.abs(incoming.volume-.225)<1e-10);
  await at(30,13);
  assert.equal(completed(),0);
  live={...live,fader:1};
  await at(31,14);
  assert.equal(completed(),1);
  assert.ok(!incoming.paused);
});

test('A/B loop waits for B and rejects out-of-range clip points', () => {
  assert.equal(loopTarget(8.9,4,9,180),null);
  assert.equal(loopTarget(9,4,9,180),4);
  assert.equal(loopTarget(4,3.9,4,180),null);
  assert.equal(loopTarget(181,4,181,180),null);
});

test('beat estimation finds a steady 120 BPM pulse but leaves silent tracks alone', () => {
  const sr=12000;
  const pcm=new Float32Array(sr*16);
  for(let start=sr/10;start<pcm.length-120;start+=sr/2) pcm.fill(.8,start,start+120);
  const beat=estimateBeatGrid(pcm,sr)!;
  assert.ok(Math.abs(beat.bpm-120)<1);
  assert.ok(Math.abs(beat.offset-.10)<.04);
  assert.equal(estimateBeatGrid(new Float32Array(sr*16),sr),null);
});

test('default end-of-track mix never completes early and retains the incoming playhead', async t => {
  const {outgoing,incoming,at,completed} = setup(t);
  await at(30);
  assert.equal(incoming.plays,0);
  await at(174);
  assert.equal(incoming.plays,1);
  await at(177,3);
  assert.ok(outgoing.volume > .6 && outgoing.volume < .7);
  assert.ok(incoming.volume > .6 && incoming.volume < .7);
  outgoing.ended = true;
  outgoing.pause();
  assert.equal(incoming.paused,false);
  assert.equal(incoming.currentTime,3);
  assert.equal(incoming.volume,.9);
  assert.equal(completed(),0);
});

test('timed mix completes exactly once before the outgoing end and promotes without replay', async t => {
  const {outgoing,incoming,at,completed,dispose} = setup(t,30);
  await at(29.9);
  assert.equal(incoming.plays,0);
  await at(30);
  await at(33,3);
  assert.ok(outgoing.volume < .9 && incoming.volume > 0);
  assert.equal(completed(),0);
  await at(36,6);
  assert.equal(completed(),1);
  assert.equal(outgoing.paused,true);
  assert.equal(incoming.paused,false);
  assert.ok(outgoing.currentTime < outgoing.duration);
  await at(37,7);
  assert.equal(completed(),1);
  dispose();
  await flush();
  assert.equal(incoming.paused,false);
  assert.equal(incoming.plays,1);
  assert.equal(incoming.currentTime,7);
});

test('pausing both decks cannot finish from wall time, and resuming keeps the playhead', async t => {
  const {outgoing,incoming,at,completed} = setup(t,30);
  await at(30);
  await at(33,3);
  outgoing.pause();
  assert.equal(incoming.paused,true);
  t.mock.timers.tick(10000);
  assert.equal(completed(),0);
  assert.equal(incoming.currentTime,3);
  await outgoing.play(); outgoing.emit('playing'); await flush();
  assert.equal(incoming.currentTime,3);
  await at(36,6);
  assert.equal(completed(),1);
});

test('an outgoing stall cancels the envelope and restores audible current audio', async t => {
  const {outgoing,incoming,at,completed} = setup(t,30);
  await at(30); await at(33,3);
  outgoing.emit('waiting');
  assert.equal(outgoing.volume,.9);
  assert.equal(incoming.paused,true);
  await at(45,3);
  t.mock.timers.tick(10000);
  assert.equal(completed(),0);
  outgoing.emit('playing'); await flush();
  await at(48,6);
  assert.equal(completed(),0);
  await at(51,9);
  assert.equal(completed(),1);
});

test('an incoming stall never fades the outgoing deck to silence or completes on outgoing time alone', async t => {
  const {outgoing,incoming,at,completed} = setup(t,30);
  await at(30); await at(33,3);
  incoming.readyState = 2; incoming.emit('waiting');
  await at(45,3);
  assert.equal(outgoing.volume,.9);
  assert.equal(incoming.volume,0);
  assert.equal(completed(),0);
  incoming.readyState = 4; incoming.emit('canplay');
  await at(51,3);
  assert.equal(completed(),0);
  assert.equal(outgoing.volume,.9);
  await at(52,9);
  assert.equal(completed(),1);
});

test('seeking cancels the old transition and a new transition gets a fresh envelope', async t => {
  const {outgoing,incoming,at,completed} = setup(t,30);
  await at(30); await at(33,3);
  outgoing.seeking = true; outgoing.emit('seeking');
  assert.equal(incoming.currentTime,0);
  assert.equal(incoming.paused,true);
  assert.equal(outgoing.volume,.9);
  await at(2);
  outgoing.seeking = false; outgoing.emit('seeked');
  t.mock.timers.tick(10000);
  assert.equal(completed(),0);
  await at(30); await at(33,3);
  assert.equal(completed(),0);
  await at(36,6);
  assert.equal(completed(),1);
});

for (const failure of ['not-ready','error','rejected-play'] as const) {
  test(`unavailable incoming (${failure}) leaves the current deck audible`, async t => {
    const {outgoing,incoming,at,completed} = setup(t,30);
    if (failure === 'not-ready') incoming.readyState = 1;
    if (failure === 'error') incoming.error = {code:4} as MediaError;
    if (failure === 'rejected-play') incoming.playResult = ()=>Promise.reject(new Error('unavailable'));
    await at(30); await at(60);
    assert.equal(outgoing.volume,.9);
    assert.equal(outgoing.paused,false);
    assert.equal(completed(),0);
  });
}

test('an incoming error during a fade restores the current deck', async t => {
  const {outgoing,incoming,at,completed} = setup(t,30);
  await at(30); await at(33,3);
  incoming.error = {code:2} as MediaError; incoming.emit('error');
  await at(60,30);
  assert.equal(outgoing.volume,.9);
  assert.equal(incoming.paused,true);
  assert.equal(completed(),0);
});

for (const cancel of ['stop','seek','pause','stall'] as const) {
  test(`${cancel} invalidates a delayed play promise and prevents a stale handoff`, async t => {
    const {outgoing,incoming,at,completed,dispose} = setup(t,30);
    let resolve!: ()=>void;
    incoming.playResult = ()=>new Promise<void>(done=>{resolve=done;});
    await at(30);
    if (cancel === 'stop') dispose();
    if (cancel === 'seek') { outgoing.seeking = true; outgoing.emit('seeking'); }
    if (cancel === 'pause') outgoing.pause();
    if (cancel === 'stall') outgoing.emit('waiting');
    incoming.paused = false; resolve(); await flush();
    assert.equal(incoming.paused,true);
    await at(90,60);
    t.mock.timers.tick(1000);
    assert.equal(outgoing.volume,.9);
    assert.equal(completed(),0);
  });
}

test('live volume, mute, speed and pitch controls reach the incoming deck', async t => {
  const {incoming,controls,at} = setup(t,30);
  controls.volume = .4; controls.muted = true; controls.rate = 1.12; controls.toneShift = true;
  await at(30); await at(33,3);
  assert.equal(incoming.muted,true);
  assert.equal(incoming.playbackRate,1.12);
  assert.equal(incoming.preservesPitch,false);
  assert.ok(incoming.volume > 0 && incoming.volume <= .4);
});

test('network stalled events with buffered audio do not cancel a healthy timed handoff', async t => {
  const {outgoing,incoming,at,completed} = setup(t,30);
  await at(30); await at(33,3);
  outgoing.emit('stalled'); incoming.emit('stalled');
  await at(36,6);
  assert.equal(completed(),1);
  assert.equal(incoming.paused,false);
});

test('a pending resume cannot leave the current deck attenuated while the incoming deck is silent', async t => {
  const {outgoing,incoming,at,completed} = setup(t,30);
  await at(30); await at(35,5);
  outgoing.pause();
  incoming.playResult = ()=>new Promise<void>(()=>{});
  await outgoing.play(); outgoing.emit('playing');
  await at(60,5);
  assert.equal(outgoing.volume,.9);
  assert.equal(completed(),0);
});

test('a timer longer than a short track only starts its clamped final overlap', async t => {
  const {outgoing,incoming,at,completed} = setup(t,3600,10);
  outgoing.duration = 12; incoming.duration = 12;
  await at(5);
  assert.equal(incoming.plays,0);
  await at(9); await at(10.5,1.5);
  assert.equal(incoming.plays,1);
  assert.ok(Math.abs(outgoing.volume-incoming.volume)<1e-10);
  assert.equal(completed(),0);
});

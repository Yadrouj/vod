import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=name=>readFileSync(`applications/android-mobile/${name}`,'utf8');
test('background audio uses an unexported foreground media service with a real player and media session',()=>{
 const manifest=read('AndroidManifest.xml'),service=read('src/ir/sarvnema/app/AudioPlaybackService.java');
 for(const value of ['FOREGROUND_SERVICE_MEDIA_PLAYBACK','WAKE_LOCK','android:foregroundServiceType="mediaPlayback"','android:exported="false"'])assert.ok(manifest.includes(value));
 for(const value of ['new MediaPlayer()','new MediaSession(','startForeground(','AUDIO_BECOMING_NOISY','OnAudioFocusChangeListener','START_NOT_STICKY','prepareTimeout','STOP_FOREGROUND_REMOVE'])assert.ok(service.includes(value));
 assert.doesNotMatch(service,/import android.webkit|RECORD_AUDIO|getUserMedia/);
});
const handoff=(tracks,document={})=>runInNewContext(read('res/raw/audio_handoff.js'),{
  document:Object.assign(document,{querySelectorAll:()=>tracks,title:'Music'}),navigator:{mediaSession:{metadata:{title:'Track',artist:'Singer'}}}
});
const song=()=>Object.assign(new EventTarget(),{dataset:{analyticsId:'music:a'},paused:true,ended:false,currentSrc:'https://example.com/song.mp3',
  currentTime:10,readyState:4,playbackRate:1,volume:.5,pause(){this.paused=true;this.dispatchEvent(new Event('pause'));}});
test('capture skips paused players and never revives a manually paused track',()=>{
  const idle=song(),active=Object.assign(song(),{paused:false,dataset:{analyticsId:'music:b'}});
  const bridge=handoff([idle,active]);assert.equal(JSON.parse(bridge.capture()).id,'b');
  active.pause();assert.equal(bridge.capture(),null);
});
test('screen-off zero cannot rewind a playing track but a visible seek to zero is respected',()=>{
  const a=Object.assign(song(),{paused:false,currentTime:67.5}),doc={hidden:false},bridge=handoff([a],doc);
  bridge.capture();doc.hidden=true;a.currentTime=0;a.dispatchEvent(new Event('timeupdate'));a.pause();
  assert.equal(JSON.parse(bridge.capture()).position,67.5);
  doc.hidden=false;a.paused=false;a.dispatchEvent(new Event('seeking'));a.dispatchEvent(new Event('seeked'));
  doc.hidden=true;assert.equal(JSON.parse(bridge.capture()).position,0);
  a.currentSrc='https://example.com/another.mp3';a.pause();assert.equal(bridge.capture(),null);
});
test('a completed native queue stays stopped on unlock',()=>{
  const a=Object.assign(song(),{paused:false}),doc={hidden:true},bridge=handoff([a],doc);
  bridge.capture();
  assert.equal(bridge.restore('a','1:1',130,false,true),true);
  assert.ok(a.paused);assert.equal(bridge.capture(),null);
});
test('screen-off pause transfers the interrupted track; a visible manual pause before lock does not',()=>{
  const a=song(),doc={hidden:false},bridge=handoff([a],doc);
  bridge.capture();a.paused=false;a.dispatchEvent(new Event('playing'));
  doc.hidden=true;a.pause();assert.equal(JSON.parse(bridge.capture()).id,'a');
  doc.hidden=false;a.pause();doc.hidden=true;assert.equal(bridge.capture(),null);
});
test('an explicit pause while a share sheet is covering the app is not revived on background transfer',()=>{
  const a=Object.assign(song(),{paused:false}),doc={hidden:false},bridge=handoff([a],doc);bridge.capture();
  doc.hidden=true;const event=new Event('sarvnema:music-intent');Object.defineProperty(event,'detail',{value:{playing:false}});a.dispatchEvent(event);a.pause();
  assert.equal(bridge.capture(),null);
});
test('native keeps ownership through pending and rejected play; returning from lock restores once',async()=>{
  const a=song(),bridge=handoff([a]);let resolve,reject,calls=0;
  a.play=()=>{calls++;return new Promise((ok,no)=>{resolve=ok;reject=no;});};
  const restore=()=>bridge.restore('a','1:1',21,true);
  assert.equal(restore(),false);assert.equal(restore(),false);assert.equal(calls,1);
  reject(new Error('interrupted'));await Promise.resolve();assert.equal(restore(),false);assert.equal(calls,1);
  assert.equal(bridge.restore('a','2:1',35,true),false);assert.equal(a.currentTime,35);
  a.paused=false;resolve();await Promise.resolve();a.currentTime=36;
  assert.equal(bridge.restore('a','2:1',35,true),true);assert.equal(a.currentTime,36);
  assert.equal(bridge.restore('a','3:1',38,false),true);assert.ok(a.paused);assert.equal(calls,2);
});
test('handoff is origin-scoped, preserves position/rate/volume, and does not expose a JS bridge',()=>{
 const bridge=read('src/ir/sarvnema/app/BackgroundAudio.java'),activity=read('src/ir/sarvnema/app/MainActivity.java');
 assert.ok(activity.includes('backgroundAudio.pause()'));assert.ok(activity.includes('backgroundAudio.resume()'));
 for(const value of ['UrlPolicy.trusted(originPage)','originPage.equals(web.getUrl())','UrlPolicy.https(url)','UrlPolicy.trusted(url)','putExtra("position"','putExtra("rate"','putExtra("gain"','restoreNativeAudio','isFinishing()'])assert.ok(bridge.includes(value),value);
 assert.doesNotMatch(bridge,/addJavascriptInterface/);assert.ok(bridge.includes('JSONObject.quote('));
});

test('background transfer pre-buffers and waits for real playback instead of pausing before prepare',()=>{
 const bridge=read('src/ir/sarvnema/app/BackgroundAudio.java'),service=read('src/ir/sarvnema/app/AudioPlaybackService.java');
 assert.match(bridge,/AudioPlaybackService\.PREPARE/);
 assert.match(bridge,/awaitNative\(transferGeneration/);
 const wait=bridge.slice(bridge.indexOf('private void awaitNative'),bridge.indexOf('private boolean startNative'));
 assert.ok(wait.indexOf('state.getBoolean("ready")') < wait.indexOf('web.onPause()'));
 assert.match(wait,/epoch!=generation\|\|foreground/);
 assert.match(wait,/postDelayed\(.*50\)/);
 const start=service.slice(service.indexOf('if(reuse)'),service.indexOf('private void play()'));
 assert.ok(start.indexOf('return START_NOT_STICKY')<start.indexOf('player.release()'),'same-source warm decoder is reused, not reconnected');
 assert.match(service,/setOnSeekCompleteListener/);
 assert.match(service,/positionCapturedAt=SystemClock.elapsedRealtime/);
 assert.match(service,/service\.player\.isPlaying\(\)/,'wantsPlay alone is not a readiness acknowledgement');
 assert.match(service,/if\(warming&&!standby&&sessionId!=0\)/);
 assert.match(service,/if\(aligning&&wantsPlay/,'a notification seek is not mistaken for an initial handoff');
});
test('a share sheet does not trigger a player handoff; actual backgrounding primes and transfers',()=>{
 const activity=read('src/ir/sarvnema/app/MainActivity.java'),bridge=read('src/ir/sarvnema/app/BackgroundAudio.java');
 const paused=activity.slice(activity.indexOf('protected void onPause()'),activity.indexOf('protected void onStop()'));
 assert.match(paused,/backgroundAudio\.hold\(\)/);assert.doesNotMatch(paused,/backgroundAudio\.pause\(\)/);
 const hold=bridge.slice(bridge.indexOf('void hold()'),bridge.indexOf('private void restoreNativeAudio'));
 assert.match(hold,/AudioPlaybackService\.prime/);assert.doesNotMatch(hold,/web\.onPause\(\)|m\.pause\(\)|startNative\(/);
 assert.match(activity,/onStop\(\).*backgroundAudio\.pause\(\)/);
 assert.match(bridge,/!state.getBoolean\("ready"\)&&!state.getBoolean\("paused"\)/,'failed preparation is not mistaken for a deliberate pause');
});

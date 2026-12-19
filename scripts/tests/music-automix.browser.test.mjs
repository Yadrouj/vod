import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const origin=process.env.APPS_TEST_ORIGIN;

// Two distinct URLs can play the same silent PCM fixture without contacting a publisher.
function fixture(seconds=12) {
  const size=seconds*8000*2, wav=Buffer.alloc(44+size);
  wav.write('RIFF');wav.writeUInt32LE(size+36,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(size,40);
  return wav;
}

async function setup(t,seconds=12) {
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  await page.addInitScript(()=>{
    window.djFilters=[];
    const NativeAudioContext=window.AudioContext;
    window.AudioContext=class extends NativeAudioContext {
      createBiquadFilter(){const node=super.createBiquadFilter();window.djFilters.push(node);return node;}
    };
  });
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200));});
  const bytes=fixture(seconds);
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(req.resourceType()==='media'||url.pathname==='/api/music/media'){
      const start=Number(req.headers().range?.match(/^bytes=(\d+)/)?.[1]||0);
      return route.fulfill({status:206,contentType:'audio/wav',headers:{'accept-ranges':'bytes',
        'content-range':'bytes '+start+'-'+(bytes.length-1)+'/'+bytes.length},body:bytes.subarray(start)});
    }
    return url.origin===origin && req.resourceType()!=='image'?route.continue():route.abort();
  });
  await page.goto(origin+'/music/artists/habib',{waitUntil:'domcontentloaded',timeout:90000});
  const host=page.locator('#persistent-music-player');
  const toggle=host.getByRole('button',{name:/AutoMix/});
  await toggle.click();
  const dialog=page.locator('dialog[data-responsive-dialog]');
  return {page,host,toggle,dialog,errors};
}

const options={skip:!origin || !process.env.PLAYWRIGHT_MODULE,timeout:150000};

test('default end-of-track mix: custom order, both decks pause and incoming becomes primary without restart',
  options,async t=>{
  const {page,host,toggle,dialog,errors}=await setup(t);
  assert.equal(await dialog.getByRole('button',{name:'پایان آهنگ',exact:true}).getAttribute('aria-pressed'),'true');
  await dialog.getByText('پاک کردن انتخاب‌ها').click();
  const start=dialog.locator('[data-start-mix]');
  const tracks=dialog.locator('button[aria-pressed]').filter({has:page.locator('strong')});
  await tracks.nth(2).click();
  assert.ok(await start.isDisabled());
  await tracks.first().click();
  await start.click();
  const first=host.locator('audio[data-native-queue]');
  await page.waitForFunction(()=>document.querySelector('audio[data-native-queue]')?.currentTime>0);
  const ids=await first.evaluate(a=>JSON.parse(a.dataset.nativeQueue).map(t=>t.id));
  assert.equal(ids.length,2);
  assert.equal(await first.getAttribute('data-analytics-id'),'music:'+ids[0]);
  await first.evaluate(a=>{a.currentTime=5;});
  await page.waitForTimeout(300);
  assert.ok(await host.locator('[data-automix-incoming]').evaluate(a=>a.paused));
  await first.evaluate(a=>{a.currentTime=9.1;});
  await page.waitForFunction(()=>{
    const a=document.querySelector('audio[data-native-queue]'),b=document.querySelector('[data-automix-incoming]');
    if(b?.volume>.12 && a.volume<.89 && !b.paused && !a.paused){window.incoming=b;return true;}
  },null,{timeout:8000});
  await host.getByRole('button',{name:'Pause',exact:true}).click();
  assert.ok(await page.evaluate(()=>window.incoming.paused));
  await host.getByRole('button',{name:'Play',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('audio[data-native-queue]')===window.incoming,null,{timeout:8000});
  assert.equal(await first.getAttribute('data-analytics-id'),'music:'+ids[1]);
  assert.ok(await first.evaluate(a=>!a.paused && a.currentTime>1.5 && a.volume>.85));
  await toggle.click();
  await dialog.getByText('خاموش کردن').click();
  assert.equal(await host.locator('audio').count(),1);
  assert.equal(await first.getAttribute('data-analytics-id'),'music:'+ids[1]);
  assert.deepEqual(errors,[]);
});

test('timed mix starts before the end, preserves settings updates and promotes the keyed incoming deck once',
  options,async t=>{
  const {page,host,toggle,dialog,errors}=await setup(t,40);
  await dialog.getByText('پاک کردن انتخاب‌ها').click();
  const tracks=dialog.locator('button[aria-pressed]').filter({has:page.locator('strong')});
  await tracks.first().click(); await tracks.nth(1).click(); await tracks.nth(2).click();
  await dialog.getByRole('button',{name:'زمان دلخواه',exact:true}).click();
  const timer=dialog.getByRole('spinbutton',{name:'ثانیه تا شروع میکس'});
  const start=dialog.locator('[data-start-mix]');
  await timer.fill('0'); assert.ok(await start.isDisabled());
  await timer.fill('3601'); assert.ok(await start.isDisabled());
  await timer.fill('5');
  await dialog.getByRole('group',{name:'مدت ترکیب',exact:true}).getByRole('button',{name:'۳ ثانیه',exact:true}).click();
  await start.click();
  const primary=host.locator('audio[data-native-queue]');
  await page.waitForFunction(()=>document.querySelector('audio[data-native-queue]')?.currentTime>0);
  const ids=await primary.evaluate(a=>JSON.parse(a.dataset.nativeQueue).map(t=>t.id));
  assert.equal(ids.length,3);
  await primary.evaluate(a=>{
    window.original=a;
    // A previous visit to the incoming track must not overwrite its live playhead on promotion.
    const id=JSON.parse(a.dataset.nativeQueue)[1].id;
    localStorage.setItem('sarvnema-music-playback',JSON.stringify({id,time:22,updatedAt:Date.now()}));
  });
  await primary.evaluate(a=>{a.currentTime=4.8;});
  await page.waitForFunction(()=>{
    const a=document.querySelector('audio[data-native-queue]'),b=document.querySelector('[data-automix-incoming]');
    if(b?.volume>.1 && a.volume<.89 && !b.paused && !a.paused){
      window.incoming=b;window.handoffPlays=0;window.handoffSeeks=0;
      b.addEventListener('play',()=>window.handoffPlays++);
      b.addEventListener('seeking',()=>window.handoffSeeks++);
      return true;
    }
  },null,{timeout:10000});
  await host.getByRole('button',{name:'Pause',exact:true}).click();
  assert.ok(await page.evaluate(()=>window.incoming.paused));
  await host.getByRole('button',{name:'Play',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('audio[data-native-queue]')===window.incoming,null,{timeout:10000});
  assert.equal(await primary.getAttribute('data-analytics-id'),'music:'+ids[1]);
  assert.ok(await page.evaluate(()=>window.original.paused&&!window.original.ended&&window.original.currentTime<15));
  assert.ok(await primary.evaluate(a=>!a.paused&&a.currentTime>=2.8&&a.currentTime<10));
  assert.equal(await page.evaluate(()=>window.handoffPlays),1); // The explicit resume, not the promotion.
  assert.equal(await page.evaluate(()=>window.handoffSeeks),0);

  // Keep the second track away from the head while updating the timer and selection.
  await host.getByRole('button',{name:'Pause',exact:true}).click();
  const before=await primary.evaluate(a=>{window.currentDeck=a;return a.currentTime;});
  await toggle.click();
  assert.equal(await timer.inputValue(),'5');
  await tracks.nth(2).click(); await tracks.nth(2).click();
  await timer.fill('30');
  await start.click();
  assert.ok(await primary.evaluate(a=>a===window.currentDeck&&a.paused));
  assert.ok(Math.abs((await primary.evaluate(a=>a.currentTime))-before)<.05);
  assert.equal(await primary.getAttribute('data-analytics-id'),'music:'+ids[1]);

  // Explicitly disable the mixer before its next scheduled start.
  await toggle.click(); await dialog.getByText('خاموش کردن').click();
  assert.equal(await host.locator('audio').count(),1);
  await primary.evaluate(a=>{a.currentTime=31;});
  await host.getByRole('button',{name:'Play',exact:true}).click();
  await page.waitForTimeout(600);
  assert.ok(await primary.evaluate(a=>a===window.currentDeck&&!a.paused&&a.volume>.85));
  assert.equal(await primary.getAttribute('data-analytics-id'),'music:'+ids[1]);
  assert.deepEqual(errors,[]);
});

test('DJ panel controls an actual EQ, cue, beatmatched deck, A/B loop and mix out',options,async t=>{
  const {page,host,toggle,dialog,errors}=await setup(t,45);
  await dialog.getByRole('button',{name:'زمان دلخواه',exact:true}).click();
  await dialog.getByRole('spinbutton',{name:'ثانیه تا شروع میکس'}).fill('8');
  const advanced=dialog.locator('details').filter({hasText:'زمان‌بندی پیشرفته'});
  await advanced.locator('summary').click();
  await advanced.getByText('زمان پایان دستی').click();
  await advanced.getByRole('spinbutton',{name:'ثانیهٔ پایان گذار'}).fill('12');
  await advanced.getByRole('spinbutton',{name:'نقطهٔ ورود قطعهٔ بعد (ثانیه)'}).fill('2');
  await advanced.getByText(/هماهنگی ضرب \(Beatmatch\)/).click();
  await advanced.getByRole('spinbutton',{name:'BPM A'}).fill('120');
  await advanced.getByRole('spinbutton',{name:'BPM B'}).fill('115');
  await dialog.locator('[data-start-mix]').click();
  const primary=host.locator('audio[data-native-queue]');
  await page.waitForFunction(()=>document.querySelector('audio[data-native-queue]')?.currentTime>0);
  await primary.evaluate(a=>{window.original=a;});
  await toggle.click();
  const dj=dialog.locator('details').filter({hasText:'کنترل زندهٔ دو دک'});
  await dj.locator('summary').click();
  await dj.getByRole('button',{name:'فعال‌کردن اکولایزر'}).click();
  const bass=dj.getByRole('slider',{name:'Deck A bass'});
  await bass.fill('-6');
  await page.waitForFunction(()=>window.djFilters.some(node=>node.type==='lowshelf' && node.gain.value < -5));
  assert.ok(await dj.getByRole('slider',{name:'کراس‌فیدر'}).isDisabled());
  await dj.getByRole('button',{name:'دستی',exact:true}).click();
  assert.ok(await dj.getByRole('slider',{name:'کراس‌فیدر'}).isEnabled());
  await dj.getByRole('button',{name:'خودکار',exact:true}).click();

  const loop=dialog.locator('details').filter({hasText:'لوپ دو نقطه‌ای'});
  await loop.locator('summary').click();
  await loop.getByRole('spinbutton',{name:/نقطهٔ A/}).fill('1');
  await loop.getByRole('spinbutton',{name:/نقطهٔ B/}).fill('2.5');
  await loop.getByRole('button',{name:'فعال‌کردن لوپ'}).click();
  await primary.evaluate(a=>{a.currentTime=2.4;});
  await page.waitForFunction(()=>window.original.currentTime>=1&&window.original.currentTime<1.5);
  await loop.getByRole('button',{name:'خروج از لوپ'}).click();
  await dialog.getByRole('button',{name:'بستن',exact:true}).click();
  await primary.evaluate(a=>{a.currentTime=7.9;});
  await page.waitForFunction(()=>{
    const deck=document.querySelector('[data-automix-incoming]');
    if(deck&&!deck.paused&&deck.currentTime>2&&deck.playbackRate>1.03){window.djIncoming=deck;return true;}
  },null,{timeout:12000});
  await page.waitForFunction(()=>document.querySelector('audio[data-native-queue]')===window.djIncoming,null,{timeout:12000});
  assert.ok(await page.evaluate(()=>window.original.currentTime<13 && window.original.paused));
  assert.deepEqual(errors,[]);
});

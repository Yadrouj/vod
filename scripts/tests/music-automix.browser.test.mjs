import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const origin=process.env.APPS_TEST_ORIGIN;

// Two distinct URLs can play the same silent PCM fixture without contacting a publisher.
function fixture() {
  const size=12*8000*2, wav=Buffer.alloc(44+size);
  wav.write('RIFF');wav.writeUInt32LE(size+36,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(size,40);
  return wav;
}

test('artist mix: custom order, both decks pause and incoming deck becomes primary without restart',
  {skip:!origin || !process.env.PLAYWRIGHT_MODULE,timeout:120000},async t=>{
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200));});
  const bytes=fixture();
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(req.resourceType()==='media'||url.pathname==='/api/music/media'){
      const start=Number(req.headers().range?.match(/^bytes=(\d+)/)?.[1]||0);
      return route.fulfill({status:206,contentType:'audio/wav',headers:{'accept-ranges':'bytes',
        'content-range':'bytes '+start+'-'+(bytes.length-1)+'/'+bytes.length},body:bytes.subarray(start)});
    }
    return url.origin===origin && req.resourceType()!=='image'?route.continue():route.abort();
  });
  await page.goto(origin+'/music/artists/habib',{waitUntil:'domcontentloaded',timeout:60000});
  const host=page.locator('#persistent-music-player');
  const toggle=host.getByRole('button',{name:/AutoMix/});
  await toggle.click();
  const dialog=page.locator('dialog[data-responsive-dialog]');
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

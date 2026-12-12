import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
const origin=process.env.APPS_TEST_ORIGIN;
test('mobile and desktop sharing: dialog, branding, music autoplay and direct download access',
  {skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:240000},async()=>{
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser=await chromium.launch({channel:'chrome',args:['--autoplay-policy=no-user-gesture-required']});
  try{for(const width of [393,1280]){
    const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block',permissions:['clipboard-read','clipboard-write']});
    const page=await ctx.newPage(),id='upload-c1f6e803cd49450bf3fb',share='/s/music/'+id;
    // Real bundled MP3 bytes, isolated from antivirus/proxy delays in local
    // Chromium ranged file requests. Production origin/ranges are probed separately.
    const audio=await readFile('public/media/music/uploads/c1f6e803cd49450bf3fb22baade3e6ff5626caf4c8ccc69679051a252faba82e.mp3');
    await page.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.pathname.endsWith('.mp3')){
        const match=req.headers().range?.match(/^bytes=(\d+)-(\d*)$/),start=Number(match?.[1]||0),end=Math.min(Number(match?.[2]||audio.length-1),audio.length-1);
        return route.fulfill({status:match?206:200,contentType:'audio/mpeg',body:audio.subarray(start,end+1),headers:{'accept-ranges':'bytes',...(match?{'content-range':`bytes ${start}-${end}/${audio.length}`}:{})}});
      }
      if(req.resourceType()==='image'||url.origin!==origin)return route.abort();
      return route.continue();
    });
    await page.goto(origin+'/music/'+id,{waitUntil:'domcontentloaded',timeout:90000});
    await page.getByRole('button',{name:/اشتراک‌گذاری/}).first().click();
    const panel=page.locator('dialog[data-responsive-dialog]');await panel.waitFor();
    assert.ok((await panel.boundingBox()).width<=width+1);
    assert.equal(await panel.locator('a[href^="https://t.me/share/url"]').count(),1);
    await panel.getByRole('button',{name:'کپی لینک',exact:true}).click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'https://sarvnema.ir'+share);
    await page.keyboard.press('Escape');await panel.waitFor({state:'detached'});
    await page.goto(origin+share,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>[...document.querySelectorAll('audio')].some(a=>a.readyState>=2&&!a.paused&&a.currentTime>0),null,{timeout:30000});
    assert.ok(await page.locator('a[href*="/download/continue"]').count()>0);
    assert.match(await page.locator('meta[property="og:image"]').getAttribute('content'),/\/api\/share-image\/music\//);
    assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'),'noindex, follow');
    const img=await ctx.request.get(origin+'/api/share-image/music/'+id,{timeout:60000});
    assert.equal(img.status(),200);assert.match(img.headers()['content-type'],/image\/png/);
    const bytes=await img.body();assert.equal(bytes.readUInt32BE(16),1200);assert.equal(bytes.readUInt32BE(20),630);
    if(width===393)await import('node:fs/promises').then(fs=>fs.writeFile('.media-cache/share-preview-music.png',bytes));
    await ctx.close();
  }}finally{await browser.close();}
});
test('a shared series episode opens the real player, autoplays when permitted and retains download navigation',
  {skip:!origin||!process.env.PLAYWRIGHT_MODULE,timeout:120000},async()=>{
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const browser=await chromium.launch({channel:'chrome',args:['--autoplay-policy=no-user-gesture-required']});
  try{
    const page=await browser.newPage({viewport:{width:393,height:850},serviceWorkers:'block'});
    const bytes=await readFile('scripts/tests/fixtures/player-video.mp4');
    await page.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      if(req.resourceType()==='media'||/\.(mkv|mp4)(?:\?|$)/i.test(url.href)){
        const match=req.headers().range?.match(/^bytes=(\d+)-(\d*)$/),start=Number(match?.[1]||0),end=Math.min(Number(match?.[2]||bytes.length-1),bytes.length-1);
        return route.fulfill({status:match?206:200,contentType:'video/mp4',body:bytes.subarray(start,end+1),headers:{'accept-ranges':'bytes','access-control-allow-origin':'*',...(match?{'content-range':`bytes ${start}-${end}/${bytes.length}`}:{})}});
      }
      if(req.resourceType()==='image'||url.origin!==origin)return route.abort();
      return route.continue();
    });
    await page.goto(origin+'/s/video/tt1442437?season=1&episode=2',{waitUntil:'domcontentloaded',timeout:90000});
    await page.waitForFunction(()=>[...document.querySelectorAll('video.player')].some(v=>v.readyState>=2&&!v.paused&&v.currentTime>0),null,{timeout:30000});
    const src=await page.locator('video.player').getAttribute('src');
    assert.match(decodeURIComponent(src),/S01E02/i);
    assert.ok(await page.locator('a[href="/tt1442437#downloads"]').count()>0);
    assert.match(await page.locator('meta[property="og:image"]').getAttribute('content'),/\/share-image\/video\/tt1442437$/);
    // Share the selected episode rather than dropping visitors at the first episode.
    await page.getByRole('button',{name:/اشتراک‌گذاری/}).first().click();
    const composer=await page.locator('dialog[open] a[href^="https://t.me/share/url"]').getAttribute('href');
    const shared=new URL(new URL(composer).searchParams.get('url'));
    assert.equal(shared.searchParams.get('season'),'1');assert.equal(shared.searchParams.get('episode'),'2');
  }finally{await browser.close();}
});

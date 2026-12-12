import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const origin=process.env.APPS_TEST_ORIGIN;
const enabled=!!origin&&!!process.env.PLAYWRIGHT_MODULE;
const bundle=JSON.parse(await readFile('lib/data/music-upload-2026-12-05.json','utf8')),track=bundle.tracks[0];
const audio=await readFile('public/media/music/uploads/c1f6e803cd49450bf3fb22baade3e6ff5626caf4c8ccc69679051a252faba82e.mp3');
const queue=[{...track,id:'resume-before',title:'Previous'},{...track},{...track,id:'resume-after',title:'Next'}];
async function browser(){const engines=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);return process.env.APPS_TEST_BROWSER==='webkit'?engines.webkit.launch():engines.chromium.launch({channel:'chrome',args:['--autoplay-policy=no-user-gesture-required']});}
async function pageFor(browser,{installed=true,width=393,seed=false,playing=false}={}){
 const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:'block'});
 await page.addInitScript(({installed,seed,playing,id,ids})=>{
   if(installed)Object.defineProperty(navigator,'standalone',{configurable:true,value:true});
   window.__sarvHidden=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.__sarvHidden});
   window.__visibility=hidden=>{window.__sarvHidden=hidden;document.dispatchEvent(new Event('visibilitychange'));};
   if(seed&&!sessionStorage.getItem('seeded')){
     sessionStorage.setItem('seeded','1');
     localStorage.setItem('sarvnema:app-page:v1',JSON.stringify({version:1,href:'/browse?type=series&year=2026',x:0,y:0,at:Date.now()}));
     localStorage.setItem('sarvnema:music-session:v1',JSON.stringify({version:1,id,queue:ids,position:37,playing,volume:.6,muted:false,rate:1,shuffle:false,repeat:'all',albumMode:true,origin:'/music/'+id,at:Date.now()}));
   }
 },{installed,seed,playing,id:track.id,ids:queue.map(t=>t.id)});
 await page.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin||req.resourceType()==='image')return route.abort();
   if(url.pathname==='/api/music/tracks')return route.fulfill({json:{tracks:queue}});
   if(req.resourceType()==='media'||url.pathname.endsWith('.mp3')){
     const match=req.headers().range?.match(/^bytes=(\d+)-(\d*)$/),start=Number(match?.[1]||0),end=Math.min(Number(match?.[2]||audio.length-1),audio.length-1);
     return route.fulfill({status:match?206:200,contentType:'audio/mpeg',body:audio.subarray(start,end+1),headers:{'accept-ranges':'bytes',...(match?{'content-range':`bytes ${start}-${end}/${audio.length}`}:{})}});
   }
   return route.continue();
 });
 return page;
}
test('iPhone/iPad install card is explicit, accessible and fits small and large screens',{skip:!enabled,timeout:120000},async()=>{
 const b=await browser();try{for(const width of [320,393,1280]){
   const p=await pageFor(b,{installed:false,width});await p.goto(origin+'/apps',{waitUntil:'domcontentloaded'});
   const card=p.locator('[data-app-edition=ios]:visible');await card.waitFor();assert.equal(await card.count(),1);
   assert.ok((await card.innerText()).includes('Add to Home Screen'));assert.ok((await card.innerText()).includes('Open as Web App'));
   assert.equal(await card.locator('a[download]').count(),0,'no fake IPA/APK download for iOS');
   const box=await card.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width+1);
   assert.ok(await p.locator('a[href="#ios"]').count()>0);await p.close();
 }}finally{await b.close();}
});
test('installed app recovers the last page, paused queue and position; warm resume keeps its audio element',{skip:!enabled,timeout:180000},async()=>{
 const b=await browser();try{
 const p=await pageFor(b,{seed:true});await p.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await p.waitForURL(u=>u.pathname==='/browse'&&u.searchParams.get('year')==='2026');
 const host=p.locator('#persistent-music-player'),a=host.locator('audio');await a.waitFor({state:'attached'});
 await p.waitForFunction(()=>{const a=document.querySelector('audio');return a?.readyState>=1&&Math.abs(a.currentTime-37)<.6;}).catch(async error=>{
   console.error('Paused recovery state',await a.evaluate(a=>({ready:a.readyState,time:a.currentTime,duration:a.duration,network:a.networkState,error:a.error?.code,message:a.error?.message,src:a.currentSrc,paused:a.paused})));
   throw error;
 });
 assert.equal(await a.evaluate(a=>a.paused),true,'a deliberately paused checkpoint must stay paused');
 assert.deepEqual(await a.evaluate(a=>JSON.parse(a.dataset.nativeQueue).map(t=>t.id)),queue.map(t=>t.id));
 assert.equal(await host.getAttribute('data-music-compact'),'true');assert.ok((await host.boundingBox()).height<=82,'floating player is a thin bar');
 await mkdir('.media-cache/ios-music-check',{recursive:true});await p.screenshot({path:'.media-cache/ios-music-check/compact-player.png'});
 await a.evaluate(a=>{window.__sameAudio=a;});await host.getByRole('button',{name:'Play',exact:true}).click();await p.waitForFunction(()=>!document.querySelector('audio').paused);
 await p.evaluate(()=>{window.__visibility(true);document.querySelector('audio').pause();window.dispatchEvent(new Event('pagehide'));});
 await p.evaluate(()=>window.__visibility(false));await p.waitForFunction(()=>!document.querySelector('audio').paused);
 assert.equal(await a.evaluate(a=>a===window.__sameAudio),true);assert.ok(await a.evaluate(a=>a.currentTime>=37));
 assert.equal(new URL(p.url()).pathname,'/browse');
 await host.getByRole('button',{name:'Pause',exact:true}).click();
 await p.evaluate(()=>{window.__visibility(true);window.__visibility(false);window.dispatchEvent(new Event('pageshow'));});
 assert.equal(await a.evaluate(a=>a.paused),true);
 await host.getByRole('button',{name:'بستن و قطع موسیقی',exact:true}).click();
 assert.equal(await p.evaluate(()=>localStorage.getItem('sarvnema:music-session:v1')),null);
 await p.goto(origin+'/',{waitUntil:'domcontentloaded'});await p.waitForURL('**/browse?type=series&year=2026');assert.equal(await p.locator('#persistent-music-player').count(),0);
 }finally{await b.close();}
});
test('explicit incoming links and regular browser visits are never hijacked by installed-app recovery',{skip:!enabled,timeout:120000},async()=>{
 const b=await browser();try{
 const p=await pageFor(b,{seed:true});await p.goto(origin+'/music/'+track.id,{waitUntil:'domcontentloaded'});await p.locator('audio').waitFor({state:'attached'});
 assert.equal(new URL(p.url()).pathname,'/music/'+track.id);assert.equal(await p.locator('audio').evaluate(a=>a.paused),true);await p.close();
 const normal=await pageFor(b,{seed:true,installed:false});await normal.goto(origin+'/apps',{waitUntil:'domcontentloaded'});assert.equal(new URL(normal.url()).pathname,'/apps');await normal.close();
 }finally{await b.close();}
});
test('native file sharing sends original audio and a branded caption without pausing, and library shows viewed/played music',{skip:!enabled,timeout:180000},async()=>{
 const b=await browser();try{
 const p=await pageFor(b);
 await p.addInitScript(()=>{
   Object.defineProperty(navigator,'canShare',{configurable:true,value:data=>!!data.files?.length});
   Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{
     const f=data.files?.[0];window.__shared={title:data.title,text:data.text,name:f?.name,type:f?.type,bytes:f?.size,playing:!document.querySelector('audio').paused,
       sha:f?[...new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join(''):null};
   }});
 });
 await p.goto(origin+'/music/'+track.id,{waitUntil:'domcontentloaded'});const a=p.locator('audio');await a.waitFor({state:'attached'});await p.locator('#persistent-music-player').getByRole('button',{name:'Play',exact:true}).click();
 await p.getByRole('button',{name:/اشتراک‌گذاری/}).first().click();const panel=p.locator('dialog[data-responsive-dialog]');await panel.waitFor();
 await panel.getByRole('button',{name:'آماده کردن فایل آهنگ',exact:true}).click();
 const send=panel.getByRole('button',{name:'ارسال فایل؛ انتخاب تلگرام',exact:true});await send.waitFor();assert.equal(await p.evaluate(()=>window.__shared),undefined,'preparation never sends anything');
 await send.click();await p.waitForFunction(()=>window.__shared?.sha);
 const shared=await p.evaluate(()=>window.__shared);assert.equal(shared.sha,createHash('sha256').update(audio).digest('hex'));assert.equal(shared.type,'audio/mpeg');assert.equal(shared.playing,true);assert.match(shared.name,/SarvNema\.mp3$/);assert.match(shared.text,/https:\/\/sarvnema\.ir\/s\/music\//);
 await p.keyboard.press('Escape');assert.equal(await a.evaluate(a=>a.paused),false);
 await p.getByRole('link',{name:/بازگشت به موسیقی/}).click();const host=p.locator('#persistent-music-player');await p.waitForFunction(()=>document.querySelector('#persistent-music-player')?.dataset.musicCompact==='true');
 assert.ok((await host.boundingBox()).height<=82);
 await p.locator('button.app-nav-library').click();await p.getByRole('button',{name:/موسیقی اخیر/}).click();
 const recent=p.locator('[data-music-history=played]');await recent.locator('li').first().waitFor();assert.ok(await recent.locator('a[href*="'+track.id+'"]').count()>0);
 await p.getByRole('button',{name:'دیده‌ها',exact:true}).click();await p.locator('[data-music-history=viewed] li').first().waitFor();
 assert.ok(await p.locator('[data-music-history=viewed] a[href*="'+track.id+'"]').count()>0);
 await mkdir('.media-cache/ios-music-check',{recursive:true});await p.screenshot({path:'.media-cache/ios-music-check/recent-music.png'});
 }finally{await b.close();}
});

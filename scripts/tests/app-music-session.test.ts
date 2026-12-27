import test from 'node:test';
import assert from 'node:assert/strict';
import {appPageHref,appLaunchTarget,readAppPage,installedWebApp,isIOSDevice,APP_SESSION_TTL} from '../../lib/app-session';
import {readMusicSession,canRestoreMusic} from '../../lib/music-session';
import {parseMusicHistory} from '../../lib/music-history';
const now=Date.now();
test('installed app restores only a fresh safe root launch, never explicit deep links, Home navigation or reload',()=>{
 const saved=readAppPage(JSON.stringify({version:1,href:'/music/artists/mostafa-javidan?album=abc',at:now,x:0,y:415}),now)!;
 const launch={installed:true,href:'/',referrer:'',navigation:'navigate',saved};
 assert.equal(appLaunchTarget(launch)?.href,saved.href);
 for(const change of [{installed:false},{href:'/music/new-track'},{href:'/?q=House'},{href:'/#featured'},{referrer:'https://sarvnema.ir/music'},{navigation:'reload'},{navigation:'back_forward'}])assert.equal(appLaunchTarget({...launch,...change}),null);
 assert.equal(installedWebApp({userAgent:'iPhone',standalone:true},false),true);
 assert.equal(installedWebApp({userAgent:'SarvNemaAndroid/0.9'},true),false);
 assert.equal(installedWebApp({userAgent:'iPhone'},false),false);
 assert.equal(isIOSDevice({userAgent:'iPhone'}),true);assert.equal(isIOSDevice({userAgent:'Macintosh',platform:'MacIntel',maxTouchPoints:5}),true);assert.equal(isIOSDevice({userAgent:'Macintosh',platform:'MacIntel',maxTouchPoints:0}),false);
 assert.equal(readAppPage(JSON.stringify({...saved,at:now-APP_SESSION_TTL-1}),now),null);
});
test('page checkpoints keep useful filters but reject open redirects, private paths and signed media URLs',()=>{
 assert.equal(appPageHref('/watch/tt1442437?season=1&episode=5&resume=https%3A%2F%2Fcdn.example%2Ffile.mkv%3Ftoken%3Dsecret#downloads'),'/watch/tt1442437?season=1&episode=5#downloads');
 assert.equal(appPageHref('/browse?q=دختر%20لر&type=movie&year=1933'),'/browse?q=%D8%AF%D8%AE%D8%AA%D8%B1+%D9%84%D8%B1&type=movie&year=1933');
 assert.equal(appPageHref('/browse?collection=imdb-weekly&page=2'),'/browse?collection=imdb-weekly&page=2');
 assert.equal(appPageHref('/updates?kind=episodes'),'/updates?kind=episodes');
 assert.equal(appPageHref('/classics?video=iK_yr_i3LUQ#lookup'),'/classics?video=iK_yr_i3LUQ#lookup');
 assert.equal(appPageHref('/classics?video=https://some.test/secret'),'/classics');
 assert.equal(appPageHref('/s/music/a?play=1'),'/music/a');
 assert.equal(appPageHref('/s/video/tt1?season=1&episode=2'),'/watch/tt1?season=1&episode=2');
 for(const value of ['javascript:alert(1)','//evil.example','/\\evil.example','/admin','/api/music/media?url=x','/download/continue?url=x','/watch-together/private?token=x','/music/../admin','/music\n'])assert.equal(appPageHref(value),null,value);
});
test('music checkpoint restores bounded queue, settings and position without persisting raw signed URLs',()=>{
 const saved=readMusicSession(JSON.stringify({version:1,id:'a',queue:['b','a','c','c','javascript:bad'],position:51.5,playing:false,volume:2,rate:100,repeat:'all',shuffle:true,sourceUrl:'https://cdn.example/?token=private',at:now}),now)!;
 assert.deepEqual(saved.queue,['b','a','c']);assert.equal(saved.position,51.5);assert.equal(saved.playing,false);assert.equal(saved.volume,1);assert.equal(saved.rate,2);assert.ok(!JSON.stringify(saved).includes('token'));
 assert.equal(canRestoreMusic('/music/a','/music/a'),true);assert.equal(canRestoreMusic('/s/music/new','/music/a'),false);
 for(const value of [{...saved,position:-5},{...saved,position:'7'},{...saved,id:'https://evil.example'},{...saved,at:now+86400000},{...saved,version:2}])assert.equal(readMusicSession(JSON.stringify(value),now),null);
 assert.equal(readMusicSession('bad',now),null);
});
test('recent music is device-local metadata, bounded, deduplicated and never trusts unsafe artwork',()=>{
 const rows=Array.from({length:60},(_,i)=>({id:'track-'+i,title:'Song '+i,artist:'Artist',at:now-i,cover:i?'https://sarvnema.ir/cover.jpg':'javascript:bad'}));
 const history=parseMusicHistory(JSON.stringify({viewed:[...rows,rows[0]],played:[rows[3]]}),now);
 assert.equal(history.viewed.length,50);assert.equal(history.played.length,1);assert.equal(history.viewed[0].cover,null);assert.equal(new Set(history.viewed.map(r=>r.id)).size,50);
 assert.deepEqual(parseMusicHistory('{"viewed":[{}],"played":"bad"}',now),{viewed:[],played:[]});
});

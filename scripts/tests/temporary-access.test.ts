import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request, type IncomingHttpHeaders } from 'node:http';
import { once } from 'node:events';
import { APP_WEB_ORIGIN, SITE_ORIGIN, sharingOrigin } from '../../lib/app-origin';
import { redirectPublicPage, temporaryAccessEnabled, visitorOrigin } from '../../lib/temporary-access';
import { contentShareUrl, socialShareLinks } from '../../lib/content-share';
import { appDownloadHref } from '../../lib/app-releases';

test('temporary access: real HTTP redirects only for public page requests, without changing escaped inputs', async t => {
  let enabled = true;
  const server = createServer((req, res) => {
    if (!redirectPublicPage(req, res, enabled)) res.writeHead(204).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const probe = (path: string, method='GET', headers: IncomingHttpHeaders = {}) =>
    new Promise<{status?:number; headers: IncomingHttpHeaders}>((resolve,reject) => {
      request({host:'127.0.0.1', port:addr.port, method, path, headers:{host:'sarvnema.ir',...headers}}, res => {
        res.resume();
        resolve({status:res.statusCode,headers:res.headers});
      }).on('error',reject).end();
    });
  for (const path of ['/', '/apps', '/tt0903747', '/old-iranian-1358034', '/watch/tt1?season=1&episode=2',
    '/watch-together/123?invite=a%2Bb%2F%3D', '/s/video/tt1?season=2&episode=7',
    '/music/artists/%D9%87%D8%A7%DB%8C%D8%AF%D9%87', '/music/track-1', '/mag/topics/music',
    '/download/continue?u=Xu&title=A+B&quality=720p', '/browse?q=%D8%B3&genre=a&genre=b&next=//other.site']) {
    const r=await probe(path);
    assert.equal(r.status,307,path);
    assert.equal(r.headers.location,APP_WEB_ORIGIN+path);
    assert.match(r.headers['cache-control']!,/no-store/);
    assert.equal(r.headers['referrer-policy'],'no-referrer');
    assert.equal(r.headers['x-robots-tag'],undefined);
  }
  assert.equal((await probe('/music','HEAD',{host:'WWW.SARVNEMA.IR:443'})).status,307);
  assert.equal((await probe('/','GET',{'user-agent':'Googlebot'})).status,307);
  const browser = { accept:'text/html,application/xhtml+xml', 'sec-fetch-dest':'document' };
  for (const host of ['sarvnema.ir', 'www.sarvnema.ir']) {
    // Let Next render the homepage and prompt. All other paths remain immediate.
    assert.equal((await probe('/?a=1&a=2', 'GET', { ...browser, host })).status,204);
    assert.equal((await probe('/', 'GET', { ...browser, host, cookie:'other_sn_access_v1=1' })).status,204);
    assert.equal((await probe('/', 'HEAD', { ...browser, host })).status,307);
    assert.equal((await probe('/', 'GET', { ...browser, host, cookie:'vod_locale=fa; sn_access_v1=1' })).status,307);
    for (const path of ['/apps', '/music', '/watch/tt1?episode=3']) {
      assert.equal((await probe(path, 'GET', { ...browser, host })).headers.location,APP_WEB_ORIGIN+path);
    }
  }
  for (const agent of ['SarvNemaAndroid/0.1', 'SarvNemaTV/0.1']) {
    assert.equal((await probe('/', 'GET', { ...browser, 'user-agent':agent })).status,307);
  }
  for (const host of [new URL(APP_WEB_ORIGIN).host,'localhost','sarvnema.ir.evil.test','example.com']) {
    assert.equal((await probe('/','GET',{host,'x-forwarded-host':'sarvnema.ir'})).status,204);
  }
  for (const path of ['/admin','/admin/settings','/api/music/media?id=x','/healthz','/readyz','/mcp','/socket.io/',
    '/media/img/abc','/apps/releases/app.apk','/sitemap.xml','/sitemap-1.xml','/sitemap/1.xml','/mag/sitemap.xml',
    '/mag/feed.xml','/robots.txt','/manifest.webmanifest','/sw.js','/app-icon/512','/_next/static/foo.js',
    '//example.org','/music/%2e%2e/admin','/music/%5chost','/watch/../api','/music/track.mp3']) {
    assert.equal((await probe(path)).status,204,path);
  }
  for (const method of ['POST','PUT','OPTIONS']) assert.equal((await probe('/music',method)).status,204);
  for (const headers of [{rsc:'1'},{'next-router-prefetch':'1'},{range:'bytes=0-8'}])
    assert.equal((await probe('/music','GET',headers)).status,204);
  enabled=false;
  assert.equal((await probe('/')).status,204);
});

test('fallback links stay on trusted hosts and APKs use the current domain',()=>{
  assert.equal(temporaryAccessEnabled('1'),true);
  for(const value of ['0','off','FALSE']) assert.equal(temporaryAccessEnabled(value),false);
  assert.equal(visitorOrigin(SITE_ORIGIN,true),APP_WEB_ORIGIN);
  assert.equal(visitorOrigin(SITE_ORIGIN,false),SITE_ORIGIN);
  assert.equal(visitorOrigin('https://catalog.test',true),'https://catalog.test');
  assert.equal(sharingOrigin('https://unrelated.test'),SITE_ORIGIN);
  const url=contentShareUrl('video','tt1',{season:3,episode:4},APP_WEB_ORIGIN);
  assert.equal(url,APP_WEB_ORIGIN+'/s/video/tt1?season=3&episode=4');
  assert.equal(new URL(socialShareLinks(url,'Title')[0].href).searchParams.get('url'),url);
  assert.throws(()=>socialShareLinks('https://fake@sarvnema.ir/s/music/id','title'));
  assert.equal(appDownloadHref(SITE_ORIGIN+'/apps/releases/app.apk?v=2'),'/apps/releases/app.apk?v=2');
  assert.equal(appDownloadHref('https://cdn.test/app.apk'),'https://cdn.test/app.apk');
});

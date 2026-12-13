import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../next.config';
import {APP_WEB_ORIGIN,APP_HOST_PATTERN,APP_PRIVATE_HEADERS,isPrivateAppHost,privateAppDiscoveryResponse} from '../../lib/app-origin';
import {partyInvitePath,publicPartyInvite,localPartyInvite} from '../../lib/party-invite-url';

test('private app discovery policy is exact-host scoped and never broadens native trust',()=>{
  const host=new URL(APP_WEB_ORIGIN).hostname;
  for(const value of [host,host.toUpperCase(),host+':443',host+'.'])assert.equal(isPrivateAppHost(value),true);
  for(const value of ['sarvnema.ir','other.example',host+'.attacker.example','evil@'+host,host+'/path',host+',sarvnema.ir',undefined])assert.equal(isPrivateAppHost(value),false);
  const pattern=new RegExp(`^(?:${APP_HOST_PATTERN})$`,'i');
  assert.ok(pattern.test(host));assert.ok(!pattern.test(host.replace('.', 'x')));assert.ok(!pattern.test(host+'.attacker.example'));
  const robots=privateAppDiscoveryResponse(host,'/robots.txt')!;
  assert.equal(robots.status,200);
  assert.match(robots.body,/^Allow: \u002f$/m);
  assert.doesNotMatch(robots.body,/^Disallow: \u002f$|^Sitemap:/mi);
  assert.match(robots.body,/Disallow: \/watch-together\//);
  assert.match(robots.body,/Disallow: \/api\//);
  for(const path of ['/sitemap.xml','/sitemap-0.xml','/sitemap/0.xml','/mag/sitemap.xml'])assert.equal(privateAppDiscoveryResponse(host,path)?.status,404);
  for(const path of ['/','/watch/tt0903747','/music','/manifest.webmanifest','/socket.io/'])assert.equal(privateAppDiscoveryResponse(host,path),null);
  assert.equal(privateAppDiscoveryResponse('sarvnema.ir','/robots.txt'),null);
});

test('only the app host receives crawler exclusion and no-referrer headers',async()=>{
  const headers=await config.headers!();
  const exclusion=headers.filter(rule=>rule.headers.some(h=>h.key==='X-Robots-Tag'&&h.value.includes('noarchive')));
  assert.equal(exclusion.length,1);
  assert.deepEqual(exclusion[0].has,[{type:'host',value:APP_HOST_PATTERN}]);
  assert.deepEqual(exclusion[0].headers,APP_PRIVATE_HEADERS);
});

test('default invite links use the public hostname while opening a room keeps the current app origin',()=>{
  const invite=publicPartyInvite('room-123','token +/=?&');
  assert.equal(new URL(invite).origin,'https://sarvnema.ir');
  assert.equal(new URL(invite).searchParams.get('invite'),'token +/=?&');
  assert.equal(localPartyInvite(invite),partyInvitePath('room-123','token +/=?&'));
  assert.equal(new URL(localPartyInvite(invite),APP_WEB_ORIGIN).origin,APP_WEB_ORIGIN);
  assert.equal(new URL(localPartyInvite(invite),APP_WEB_ORIGIN).searchParams.get('invite'),'token +/=?&');
});

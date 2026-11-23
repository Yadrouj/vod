import test from 'node:test';
import assert from 'node:assert/strict';
import {playableLinks,roomPlayableLinks} from '../../lib/link-labels';
import {knownMissingPlaybackLink} from '../../lib/playback-link-status';
import {sourcePublisherPage,playbackEditionLabel} from '../../lib/player-editions';
import {nextPlaybackRecovery} from '../../lib/playback-help';
import type {VodLink} from '../../lib/types';
const link=(url:string,extra:Partial<VodLink>={}):VodLink=>({url,label:'Source',group:'Dubbed',quality:'720p',size:null,release:null,season:1,episode:1,...extra});
test('an exact, observed 404 is not automatically loaded or reintroduced in a room; other publisher URLs survive',()=>{
  const bad=link('https://traffic.upera.tv/2645266-0-1080.mp4?ref=tC9v'),good=link('https://publisher.test/other.mp4');
  for(const select of [playableLinks,roomPlayableLinks])assert.deepEqual(select([bad,good],{isSeries:true}),[good]);
  assert.equal(knownMissingPlaybackLink({...bad,verifiedAt:'2026-11-24T00:00:00Z'}),false);
  assert.equal(knownMissingPlaybackLink(link('https://traffic.upera.tv/another-film.mp4')),false);
});
test('publisher links expose publisher pages, not CDNs, signed downloads or executable URLs',()=>{
  assert.deepEqual(sourcePublisherPage(link('https://cdn.test/f.mkv',{sourceProvider:'f2my',sourceUrl:'https://www.f2my.top/series/breaking-bad/'})),{href:'https://www.f2my.top/series/breaking-bad/',host:'f2my.top'});
  for(const url of ['javascript:alert(1)','https://127.0.0.1/admin','https://user:secret@example.com/title','https://cdn12.test/file.mkv','https://cdn.test/directory/'])assert.equal(sourcePublisherPage(link('https://cdn.test/f.mkv',{sourceUrl:url})),null);
  assert.deepEqual(sourcePublisherPage(link('https://cdn.test/f.mp4',{sourceProvider:'moviesho'})),{href:'https://www.moviesho.com/',host:'moviesho.com'});
  assert.deepEqual(sourcePublisherPage(link('https://glorytoon.com/f.mp4',{sourceProvider:'glorytoon',sourceUrl:'https://glorytoon.com/encanto'})),{href:'https://glorytoon.com/encanto',host:'glorytoon.com'});
  assert.match(playbackEditionLabel(link('https://cdn.test/f.mkv',{sourceProvider:'moviesho',group:'HardSub'}),true),/زیرنویس چسبیده.*مووی‌شو/);
});
test('automatic failover keeps the episode and audio edition, ignores tried URLs and terminates',()=>{
  const active=link('https://bad.test/a.mp4'),other=link('https://good.test/a.mp4'),nextEpisode=link('https://good.test/ep2.mp4',{episode:2}),subtitle=link('https://good.test/sub.mkv',{group:'HardSub'});
  const sources=[active,nextEpisode,subtitle,other];
  assert.equal(nextPlaybackRecovery(active,sources,new Set([active.url]),2)?.index,3);
  assert.equal(nextPlaybackRecovery(active,sources,new Set([active.url,other.url]),2),undefined);
  assert.equal(nextPlaybackRecovery(active,[active,nextEpisode,subtitle],new Set(),3),undefined);
});

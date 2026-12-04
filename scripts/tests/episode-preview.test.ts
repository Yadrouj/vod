import assert from 'node:assert/strict';
import test from 'node:test';
import {GET} from '../../app/api/episode-preview/[id]/[season]/[episode]/route';

const preview = (id: string, season: string, episode: string) => GET(new Request('http://localhost'),{params:Promise.resolve({id,season,episode})});
test('up-next returns a single episode-specific still and readable summary',async()=>{
  const res = await preview('tt1442437','1','2');
  assert.equal(res.status,200);
  const body = await res.json();
  assert.equal(body.title,'The Bicycle Thief');
  assert.match(body.summary,/Phil is determined/);
  assert.doesNotMatch(body.summary,/&amp;|<p>/);
  assert.equal(body.image,'/api/episode-image/tt1442437/1/2');
  assert.equal(body.url,undefined);
});
test('unknown or invalid episode coordinates do not substitute another episode',async()=>{
  for (const [id,s,e] of [['tt1442437','1','999'],['..','1','2'],['tt1442437','2','NaN']])
    assert.equal((await preview(id,s,e)).status,404);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp} from 'node:fs/promises';
import {sourceReviewTasks,reviewSources} from '../review-all-sources.mjs';
test('source review isolates new snapshots and never invokes a full catalog merge',()=>{
  const {tasks,video,music}=sourceReviewTasks('.media-cache/review-test');
  assert.equal(new Set(tasks.map(t=>t.id)).size,tasks.length);
  assert.ok(tasks.length>=20&&video.length>=8&&music.length>=7);
  for(const t of tasks){
    assert.ok(t.timeout<=240000);
    assert.ok(!t.args.includes('--merge')&&!t.args.includes('--full'));
    assert.ok(t.output.startsWith('.media-cache'));
  }
  assert.ok(tasks.find(t=>t.id==='f2my').args.includes('--no-merge'));
  assert.equal(tasks.find(t=>t.id==='curated').env.CURATED_VOD_BUDGET_MS,'200000');
});
test('failures are recorded independently, concurrency is bounded, and source archives are unchanged',async()=>{
  const root=await mkdtemp('.media-cache/review-test-');
  let current=0,peak=0,finished=0;
  const before=await readFile('public/data/music-home.json');
  const results=await reviewSources(root,{execute:async()=>{
    peak=Math.max(peak,++current);await new Promise(r=>setTimeout(r,2));current--;finished++;
    return {code:1,timedOut:false};
  }});
  assert.equal(results.length,finished);assert.ok(results.every(r=>r.code===1));assert.ok(peak<=2);
  assert.deepEqual(await readFile('public/data/music-home.json'),before);
  assert.equal(JSON.parse(await readFile(root+'/source-review.json','utf8')).sources.length,results.length);
});

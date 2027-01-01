import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,readFile,mkdtemp,writeFile} from 'node:fs/promises';
import {sourceReviewTasks,reviewSources} from '../review-all-sources.mjs';
test('source review isolates new snapshots and never invokes a full catalog merge',()=>{
  const {tasks,video,music}=sourceReviewTasks('.media-cache/review-test');
  assert.equal(new Set(tasks.map(t=>t.id)).size,tasks.length);
  for(const id of ['persian-classics','worldofmusic','aftab']) {
    assert.equal(tasks.find(t=>t.id===id).env.MUSIC_REVIEW_STATUS_DIR,'.media-cache/review-test');
  }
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
  assert.deepEqual(JSON.parse(await readFile(root+'/inputs.json','utf8')),{video:[],music:[]});
});

test('a rerun only prepares newly written, usable results in registry order',async()=>{
  const root=await mkdtemp('.media-cache/review-test-');
  await mkdir(root+'/music');
  await writeFile(root+'/series-source.json',JSON.stringify({items:[{id:'stale'}]}));
  const results=await reviewSources(root,{execute:async task=>{
    if(task.id==='moviesho')await writeFile(task.output,JSON.stringify({items:[{id:'fresh'}]}));
    if(task.id==='rozmusic')await writeFile(task.output,JSON.stringify([{id:'track'}]));
    if(task.id==='meloobit')await writeFile(task.output,JSON.stringify({tracks:[{id:'timeout'}]}));
    if(task.id==='curated')await writeFile(task.output,'{"items":[]}');
    if(task.id==='worldofmusic')await writeFile(task.output,'{"tracks":1}');
    if(task.id==='familymovie'){
      await mkdir(task.env.PUBLIC_VOD_WORK_DIR);
      await writeFile(task.output,JSON.stringify({items:[{id:'new'}]}));
      await writeFile(task.env.PUBLIC_VOD_WORK_DIR+'/report.json',JSON.stringify({
        startedAt:new Date().toISOString(),sources:[{id:task.id,state:'partial',titles:1}],
      }));
    }
    if(task.id==='f2my')throw Error('provider failed');
    return {code:0,timedOut:task.id==='meloobit'};
  }});
  const states=Object.fromEntries(results.map(r=>[r.id,r.state]));
  assert.equal(states['donyaye-series'],'stale');
  assert.equal(states.f2my,'failed');
  assert.equal(states.familymovie,'partial');
  assert.equal(states.meloobit,'timeout');
  assert.equal(states.worldofmusic,'invalid');
  assert.deepEqual(JSON.parse(await readFile(root+'/inputs.json','utf8')),{
    video:['public-familymovie/reviewed.json','moviesho-source.json'],music:['roz-source.json'],
  });
});

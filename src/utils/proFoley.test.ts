import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { PRO_FOLEY, renderProFoley } from './proFoley';
test('472 sound recipes produce unique, finite, bounded, non-silent deterministic PCM',()=>{
 const hashes=new Set<string>();assert.equal(PRO_FOLEY.length,472);
 for(const recipe of PRO_FOLEY){
  const pcm=renderProFoley(recipe,24000,recipe.duration,1,8000,1);
  assert.equal(pcm.length,Math.round(24000*recipe.duration));
  let peak=0;for(const value of pcm){assert.ok(Number.isFinite(value));peak=Math.max(peak,Math.abs(value));}
  assert.ok(peak>.01 && peak<=.95,recipe.id);assert.equal(pcm[0],0);assert.ok(Math.abs(pcm[pcm.length-1])<.02);
  const hash=createHash('sha256').update(Buffer.from(pcm.buffer)).digest('hex');hashes.add(hash);
  assert.deepEqual(pcm,renderProFoley(recipe,24000,recipe.duration,1,8000,1));
 }
 assert.equal(hashes.size,472);
});

test('physical impacts have prompt transients, short tails and bounded high-gain peaks',()=>{
 for(const id of ['pro-deep-impact','pro-steel-strike','pro-wood-knock']){
  const recipe=PRO_FOLEY.find(r=>r.id===id)!;
  const rate=48000, pcm=renderProFoley(recipe,rate,recipe.duration,1,8000,1);
  let peak=0,at=0,total=0,early=0;
  for(let i=0;i<pcm.length;i++){const x=pcm[i];if(Math.abs(x)>peak){peak=Math.abs(x);at=i;}total+=x*x;if(i<rate*.035)early+=x*x;}
  assert.ok(at<rate*.018,id+' contact must arrive promptly');
  assert.ok(early/total>.22,id+' contact energy must not vanish under a slow fade');
  const loud=renderProFoley(recipe,rate,recipe.duration,1,8000,4);
  assert.ok(loud.every(x=>Number.isFinite(x)&&Math.abs(x)<=.95),id);
  assert.ok(Math.abs(loud[0])<.001&&Math.abs(loud[loud.length-1])<.02,id);
 }
});

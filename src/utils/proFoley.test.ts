import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { PRO_FOLEY, renderProFoley } from './proFoley';
test('471 new sound recipes produce unique, finite, bounded, non-silent deterministic PCM',()=>{
 const hashes=new Set<string>();assert.equal(PRO_FOLEY.length,471);
 for(const recipe of PRO_FOLEY){
  const pcm=renderProFoley(recipe,24000,recipe.duration,1,8000,1);
  assert.equal(pcm.length,Math.round(24000*recipe.duration));
  let peak=0;for(const value of pcm){assert.ok(Number.isFinite(value));peak=Math.max(peak,Math.abs(value));}
  assert.ok(peak>.01 && peak<=.95,recipe.id);assert.equal(pcm[0],0);assert.ok(Math.abs(pcm[pcm.length-1])<.02);
  const hash=createHash('sha256').update(Buffer.from(pcm.buffer)).digest('hex');hashes.add(hash);
  assert.deepEqual(pcm,renderProFoley(recipe,24000,recipe.duration,1,8000,1));
 }
 assert.equal(hashes.size,471);
});

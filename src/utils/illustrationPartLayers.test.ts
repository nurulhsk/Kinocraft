import test from 'node:test';
import assert from 'node:assert/strict';
import {splitAnimatedIllustrationParts} from './illustrationPartLayers';
test('appendage budget retains every real source path, including fifth and later part groups',()=>{
  const names=['Body','tail upper','wing left','arm left','leg left','head eye','fin lower','tail lower','surface','beak'];
  const paths=names.map((name,id)=>({name,id,d:`M ${id} 0 L ${id} 1`}));
  const split=splitAnimatedIllustrationParts({name:'Animal hero',paths});
  assert.equal(split.length,5);
  assert.deepEqual(split.flatMap(l=>l.paths).map(p=>p.id).sort((a,b)=>a-b),paths.map(p=>p.id));
  assert.deepEqual(split[0].paths.map(p=>p.name),['Body','head eye','fin lower','surface','beak']);
  assert.deepEqual(split.find(l=>l.part==='tail')?.paths.map(p=>p.name),['tail upper','tail lower']);
});

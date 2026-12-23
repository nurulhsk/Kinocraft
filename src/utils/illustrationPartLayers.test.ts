import test from 'node:test';
import assert from 'node:assert/strict';
import {splitAnimatedIllustrationParts} from './illustrationPartLayers';
test('appendage budget retains every real source path, including later part groups',()=>{
  const names=['Body','tail upper','wing left','arm left','leg left','head eye','fin lower','tail lower','surface','beak'];
  const paths=names.map((name,id)=>({name,id,d:`M ${id} 0 L ${id} 1`}));
  const split=splitAnimatedIllustrationParts({name:'Animal hero',paths});
  assert.equal(split.length,8);
  assert.deepEqual(split.flatMap(l=>l.paths).map(p=>p.id).sort((a,b)=>a-b),paths.map(p=>p.id));
  assert.deepEqual(split[0].paths.map(p=>p.name),['Body','surface']);
  assert.deepEqual(split.find(l=>l.part==='tail')?.paths.map(p=>p.name),['tail upper','tail lower']);
});
test('limbs group by owner and side, pivot at the joint nearest the body',()=>{
  const body={name:'Farmer kurta',nodes:[{x:500,y:500},{x:520,y:560},{x:480,y:560}]};
  const paths=[
    body,
    {name:'Farmer arm left',nodes:[{x:470,y:510},{x:420,y:600}]},
    {name:'Farmer sleeve left',nodes:[{x:468,y:512},{x:445,y:555}]},
    {name:'Farmer hand left',nodes:[{x:418,y:605}]},
    {name:'Farmer arm right',nodes:[{x:532,y:512},{x:585,y:595}]},
    {name:'Farmer leg left',nodes:[{x:488,y:565},{x:470,y:700}]},
    {name:'Farmer foot left',nodes:[{x:465,y:705}]},
    {name:'Mother arm left',nodes:[{x:300,y:510},{x:255,y:600}]},
    {name:'Farmer head',nodes:[{x:500,y:430},{x:500,y:475}]},
    {name:'Farmer head straw hat brim',nodes:[{x:460,y:425},{x:540,y:425}]},
    {name:'Boat one hull',nodes:[{x:200,y:800},{x:280,y:800}]},
    {name:'Boat two hull',nodes:[{x:700,y:820},{x:790,y:820}]},
    {name:'Paper boat pond water',nodes:[{x:100,y:850},{x:900,y:850}]},
  ];
  const split=splitAnimatedIllustrationParts({name:'Hero paddy-field',paths});
  const byPart=new Map(split.map(l=>[l.part,l]));
  assert.deepEqual(byPart.get('farmer arm left')?.paths.map(p=>p.name),
    ['Farmer arm left','Farmer sleeve left','Farmer hand left']);
  assert.ok(byPart.has('farmer arm right'));
  assert.ok(byPart.has('mother arm left'),'second person gets her own arm layer');
  assert.deepEqual(byPart.get('farmer leg left')?.paths.map(p=>p.name),
    ['Farmer leg left','Farmer foot left']);
  assert.deepEqual(byPart.get('farmer head')?.paths.map(p=>p.name),
    ['Farmer head','Farmer head straw hat brim']);
  assert.ok(byPart.has('boat one')&&byPart.has('boat two'));
  assert.ok(split[0].paths.some(p=>p.name==='Paper boat pond water'),'pond is body, not a boat part');
  // Shoulder joint (470,510), not the hand and not the frame centre.
  assert.deepEqual(byPart.get('farmer arm left')?.pivot,{x:470,y:510});
  assert.deepEqual(byPart.get('farmer leg left')?.pivot,{x:488,y:565});
});

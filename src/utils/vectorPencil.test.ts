import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pathData,validateVectorGraphic} from './vectorForge';
import {appendVectorPencilSample,vectorPencilPath,VECTOR_PENCIL_MAX_NODES,VECTOR_PENCIL_MAX_SAMPLES,type VectorPencilSample} from './vectorPencil';

const s=(x:number,y:number,scale=1):VectorPencilSample=>({point:{x,y},screen:{x:x*scale,y:y*scale}});
test('fast freehand keeps exact endpoints and emits an editable, smooth open contour',()=>{
  const p=vectorPencilPath([s(100,100),s(140,130),s(210,150),s(260,200)])!;
  assert.deepEqual([p.nodes[0].x,p.nodes[0].y],[100,100]);
  assert.deepEqual([p.nodes.at(-1)?.x,p.nodes.at(-1)?.y],[260,200]);
  assert.equal(p.closed,false);
  assert.match(pathData(p),/ C /);
  assert.equal(validateVectorGraphic({title:'Pencil proof',paths:[p]}).paths.length,1);
});
test('resampling uses CSS-pixel arclength under zoom instead of pointer event counts',()=>{
  const sparse=vectorPencilPath([s(100,100,2),s(200,100,2)])!;
  const dense=vectorPencilPath(Array.from({length:21},(_,i)=>s(100+i*5,100,2)))!;
  assert.deepEqual(sparse.nodes,dense.nodes);
  assert.equal(sparse.nodes.length,21);
  assert.equal(vectorPencilPath([s(100,100,.5),s(200,100,.5)])!.nodes.length,6);
});
test('raw accumulation stays capped without losing either end; committed geometry never exceeds 48 nodes',()=>{
  let raw:VectorPencilSample[]=[];
  for(let i=0;i<4000;i++)raw=appendVectorPencilSample(raw,{point:{x:i/4,y:300+50*Math.sin(i/70)},screen:{x:i*2,y:300}});
  assert.ok(raw.length<=VECTOR_PENCIL_MAX_SAMPLES);
  assert.equal(raw[0].point.x,0);
  assert.equal(raw.at(-1)?.point.x,999.75);
  const p=vectorPencilPath(raw)!;
  assert.equal(p.nodes.length,VECTOR_PENCIL_MAX_NODES);
  assert.equal(p.nodes.at(-1)?.x,999.75);
});
test('touch-like jitter below five screen pixels is ignored; closed-looking scribble still open',()=>{
  assert.equal(vectorPencilPath([s(10,10),s(11,12),s(12,12)]),undefined);
  const loop=vectorPencilPath([s(100,100),s(140,100),s(140,140),s(100,100)])!;
  assert.equal(loop.closed,false);
  assert.ok(loop.nodes.length>2);
});
test('existing style constraints, outline smoothing disable, and artboard bounds are enforced',()=>{
  const raw=[s(0,100),s(100,0),s(900,0),s(1000,100)];
  const p=vectorPencilPath(raw)!;
  assert.ok(p.nodes.every(n=>[...n.in??[],...n.out??[]].every(v=>v>=0&&v<=1000)));
  assert.ok(vectorPencilPath(raw,{smoothing:0})!.nodes.every(n=>!n.in&&!n.out));
  assert.equal(vectorPencilPath(raw,{width:81}),undefined);
  assert.equal(vectorPencilPath([s(-2,10),s(5,8)]),undefined);
});

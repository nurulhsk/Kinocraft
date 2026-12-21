import assert from 'node:assert/strict';
import test from 'node:test';
import {offsetVectorPolygon as offset,type OffsetPoint} from './vectorOffset';
const box = (x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const area=(p:readonly OffsetPoint[])=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a.x*b.y-a.y*b.x;},0)/2;
test('rectangle miter expands/insets by exact straight-side distances and supports reversed explicit closure',()=>{
  const original=box(0,0,10,8);
  assert.deepEqual(offset(original,2),box(-2,-2,14,12));
  assert.deepEqual(offset(original,-2),box(2,2,6,4));
  const reverse=[...original].reverse(); reverse.push(reverse[0]);
  assert.deepEqual(offset(reverse,2),box(-2,-2,14,12));
  assert.deepEqual(offset(original,0),original);
  assert.notEqual(offset(original,0),original);
});
test('bevel and an over-limit exterior miter produce bounded corners',()=>{
  const original=box(0,0,10,10);
  const bevel=offset(original,2,{join:'bevel'});
  assert.equal(bevel.length,8);
  assert.equal(area(bevel),188);
  assert.deepEqual(offset(original,2,{miterLimit:1.1}),bevel);
  assert.equal(area(offset(original,2)),196);
});
test('concave L keeps its shape and checks known analytical areas',()=>{
  const l=[{x:0,y:0},{x:10,y:0},{x:10,y:4},{x:4,y:4},{x:4,y:10},{x:0,y:10}];
  assert.equal(area(offset(l,1)),108);
  assert.equal(area(offset(l,-1)),28);
  assert.equal(offset(l,1,{join:'bevel'}).length,11);
  assert.equal(offset(l,-1,{join:'bevel'}).length,7);
});
test('rejects complete inset collapse, post-collapse reappearance, and topology change',()=>{
  const original=box(0,0,10,10);
  assert.throws(()=>offset(original,-5),/collapse/i);
  assert.throws(()=>offset(original,-6),/reverse|collapse/i);
  const thin=[{x:0,y:0},{x:4,y:0},{x:4,y:1.5},{x:8,y:1.5},{x:8,y:0},{x:12,y:0},{x:12,y:5},{x:8,y:5},{x:8,y:3.5},{x:4,y:3.5},{x:4,y:5},{x:0,y:5}];
  assert.ok(offset(thin,-0.5).length);
  assert.throws(()=>offset(thin,-1.1),/collapse|reverse|touch|cross/i);
});
test('rejects unsupported geometry/settings and does not mutate inputs',()=>{
  const original=Object.freeze(box(0,0,10,10).map(p=>Object.freeze(p)));
  assert.throws(()=>offset(original,2,{miterLimit:Infinity}),/limit/i);
  assert.throws(()=>offset(original,Infinity),/range/i);
  assert.throws(()=>offset([{x:0,y:0},{x:10,y:10},{x:0,y:10},{x:10,y:0}],1));
  assert.throws(()=>offset([{x:0,y:0},{x:3,y:0},{x:2,y:0},{x:5,y:6},{x:0,y:6}],1),/reverse|touch/i);
  assert.deepEqual(offset(original,1),box(-1,-1,12,12));
  assert.deepEqual(original,box(0,0,10,10));
});

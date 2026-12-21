import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {convertVectorAnchor} from './vectorAnchorConvert';
const p:VectorPath={name:'Corner',closed:false,fill:'none',stroke:'#424242',width:4,nodes:[
  {x:100,y:100},{x:200,y:100,in:[190,100],out:[200,130]},{x:300,y:130},
]};
const doc:VectorGraphic={title:'Test',paths:[p,{...p,name:'Other'}]};
test('Smooth preserves reference coordinate and old opposite length while changing direction',()=>{
  const r=convertVectorAnchor(doc,0,0,1,'smooth','out');
  assert.ok(r.ok&&r.changed);
  assert.deepEqual(r.path.nodes[1],{x:200,y:100,out:[200,130],in:[200,90]});
  assert.equal(r.path.nodes[0],p.nodes[0]);
  assert.deepEqual(p.nodes[1].in,[190,100]);
});
test('Symmetric mirrors the chosen reference length, and already-converted is a no-op',()=>{
  const r=convertVectorAnchor(doc,0,0,1,'symmetric','in');
  assert.ok(r.ok&&r.changed);
  assert.deepEqual(r.path.nodes[1],{x:200,y:100,in:[190,100],out:[210,100]});
  const again=convertVectorAnchor({...doc,paths:[r.path,...doc.paths.slice(1)]},0,0,1,'symmetric','in');
  assert.ok(again.ok&&!again.changed);
  assert.strictEqual(again.path,r.path);
});
test('with only one handle, Smooth preserves its position and derives a direction for the missing control',()=>{
  const path={...p,nodes:[p.nodes[0],{x:200,y:100,in:[180,100] as [number,number]},p.nodes[2]]};
  const r=convertVectorAnchor({...doc,paths:[path]},0,0,1,'smooth','out');
  assert.ok(r.ok&&r.changed);
  assert.deepEqual(r.path.nodes[1].in,[180,100]);
  assert.ok(r.path.nodes[1].out![0]>200);
  assert.equal(r.path.nodes[1].out![1],100);
});
test('Corner explicitly removes both handles, endpoints with one side cannot become Smooth',()=>{
  const sharp=convertVectorAnchor(doc,0,0,1,'corner');
  assert.ok(sharp.ok);
  assert.deepEqual(sharp.path.nodes[1],{x:200,y:100});
  assert.equal(convertVectorAnchor(doc,0,0,0,'smooth').ok,false);
});
test('locked/hidden/linked edits fail, and an over-bound mirror never mutates geometry',()=>{
  for(const flag of ['hidden','locked'])assert.equal(convertVectorAnchor({...doc,paths:[{...p,[flag]:true}]},0,0,1,'corner').ok,false);
  assert.equal(convertVectorAnchor({...doc,clips:[{source:1,target:0}]},0,0,1,'corner').ok,false);
  const edge={...p,nodes:[p.nodes[0],{x:20,y:100,out:[2000,100] as [number,number]},p.nodes[2]]};
  assert.equal(convertVectorAnchor({...doc,paths:[edge]},0,0,1,'symmetric').ok,false);
});

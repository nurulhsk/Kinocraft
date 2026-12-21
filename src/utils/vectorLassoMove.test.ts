import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {moveVectorLassoAnchors,VECTOR_LINKED_ANCHOR_MOVE_MESSAGE} from './vectorLassoMove';

const p:VectorPath={name:'Fixture',closed:true,fill:'#224466',stroke:'none',width:0,
  nodes:[{x:100,y:100,out:[120,130]},{x:300,y:100,in:[275,125]},{x:300,y:300},{x:100,y:300}],
  contours:[[{x:170,y:170},{x:220,y:170},{x:220,y:220},{x:170,y:220}]],
};
const doc:VectorGraphic={title:'Test',paths:[p,{...p,name:'Other'}]};
test('one lasso translation retains controls, unselected nodes, all other rings and source geometry',()=>{
  const r=moveVectorLassoAnchors(doc,0,0,[0,1],{x:50,y:22});
  assert.ok('path'in r&&r.changed);
  assert.deepEqual(r.path.nodes[0],{x:150,y:122,out:[170,152]});
  assert.deepEqual(r.path.nodes[1],{x:350,y:122,in:[325,147]});
  assert.strictEqual(r.path.nodes[2],p.nodes[2]);
  assert.strictEqual(r.path.contours,p.contours);
  assert.deepEqual(p.nodes[0],{x:100,y:100,out:[120,130]});
});
test('secondary contour and locked axis stay scoped, with a common rigid anchor/handle boundary',()=>{
  const r=moveVectorLassoAnchors(doc,0,1,[1,2],{x:2000,y:1},true);
  assert.ok('path'in r&&r.changed);
  assert.strictEqual(r.path.nodes,p.nodes);
  assert.strictEqual(r.path.contours?.[0][0],p.contours?.[0][0]);
  assert.deepEqual(r.path.contours?.[0][1],{x:1000,y:170});
  assert.deepEqual(r.path.contours?.[0][2],{x:1000,y:220});
});
test('rejects partial node movement on either side of any clip; unrelated input is valid',()=>{
  const linked={...doc,clips:[{source:1,target:0}]};
  for(const i of [0,1])assert.deepEqual(moveVectorLassoAnchors(linked,i,0,[0,1],{x:50,y:10}),{error:VECTOR_LINKED_ANCHOR_MOVE_MESSAGE});
  assert.ok('path'in moveVectorLassoAnchors(doc,1,0,[0,1],{x:50,y:10}));
});
test('stale, duplicate and invalid indices cannot alter the document',()=>{
  for(const indices of [[],[1,1],[2,99]])assert.ok('error'in moveVectorLassoAnchors(doc,0,0,indices,{x:2,y:1}));
  const noop=moveVectorLassoAnchors(doc,0,0,[0,1],{x:0,y:0});
  assert.deepEqual(noop,{path:p,changed:false});
});
test('locked or hidden paths cannot be changed even when the UI is bypassed',()=>{
 for(const flag of ['hidden','locked'] as const){
  const guarded={...doc,paths:[{...p,[flag]:true},doc.paths[1]]};
  const result=moveVectorLassoAnchors(guarded,0,0,[0,1],{x:50,y:10});
  assert.ok('error'in result&&/Unlock and show/.test(result.error));
  assert.deepEqual(guarded.paths[0].nodes,p.nodes);
 }
});

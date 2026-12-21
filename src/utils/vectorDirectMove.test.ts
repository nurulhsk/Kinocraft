import assert from 'node:assert/strict';
import {test} from 'node:test';
import {validateVectorGraphic,type VectorPath} from './vectorForge';
import {applyVectorMoveEdits,constrainVectorMove,vectorMoveEdits,vectorMoveFromScreen} from './vectorDirectMove';

const a:VectorPath={name:'A',closed:false,fill:'none',stroke:'#999999',width:2,nodes:[
  {x:100,y:100,out:[50,120]},{x:200,y:200,in:[180,110]},
]};
const b:VectorPath={...a,name:'B',nodes:[
  {x:900,y:8,out:[1950,-998]},{x:910,y:20,in:[850,40]},
]};
const both=[{id:'a',path:a},{id:'b',path:b}];

test('screen threshold is zoom-independent; rotated and stretched coordinates map through matrix vectors',()=>{
  assert.equal(vectorMoveFromScreen(3.9,0,{a:40,b:0,c:0,d:40}),undefined);
  assert.deepEqual(vectorMoveFromScreen(4,0,{a:.1,b:0,c:0,d:.1}),{x:.4,y:0});
  assert.deepEqual(vectorMoveFromScreen(20,15,{a:0,b:-.5,c:2,d:0}),{x:30,y:-10});
});
test('a group stays rigid and its tightest anchor/handle limits the entire move',()=>{
  assert.deepEqual(constrainVectorMove([a,b],{x:99,y:-100}),{x:50,y:-2});
  const changes=vectorMoveEdits(both,{x:99,y:-100});
  assert.deepEqual(changes[0].after.nodes[0],{x:150,y:98,out:[100,118]});
  assert.deepEqual(changes[1].after.nodes[0],{x:950,y:6,out:[2000,-1000]});
  const [pa,pb]=changes.map(e=>e.after);
  assert.equal(pb.nodes[0].x-pa.nodes[0].x,b.nodes[0].x-a.nodes[0].x);
  assert.equal(validateVectorGraphic({title:'Moved paths',paths:[pa,pb]}).paths.length,2);
  assert.notStrictEqual(pa.nodes,a.nodes);
  assert.deepEqual(a.nodes[0],{x:100,y:100,out:[50,120]});
});
test('Shift locks dominant requested model axis before bounded clamping',()=>{
  assert.deepEqual(constrainVectorMove([a,b],{x:99,y:-100},true),{x:0,y:-2});
  assert.deepEqual(constrainVectorMove([a,b],{x:99,y:99},true),{x:50,y:0});
  assert.deepEqual(constrainVectorMove([a],{x:0,y:0},true),{x:0,y:0});
  assert.deepEqual(vectorMoveEdits(both,{x:0,y:0}),[]);
});
test('batch commits only when every stable target still has its original path',()=>{
  const edits=vectorMoveEdits(both,{x:4,y:14});
  const extra={id:'c',path:{...a,name:'Unselected'}};
  const moved=applyVectorMoveEdits([both[1],extra,both[0]],edits)!;
  assert.deepEqual(moved.map(item=>item.id),['b','c','a']);
  assert.strictEqual(moved[1],extra);
  assert.equal(applyVectorMoveEdits([{id:'a',path:{...a}},both[1]],edits),undefined);
  assert.equal(applyVectorMoveEdits([both[0]],edits),undefined);
});
test('invalid or out-of-contract geometry never creates a broken edit',()=>{
  assert.deepEqual(vectorMoveEdits(both,{x:NaN,y:2}),[]);
  const broken={...a,nodes:[{x:-20,y:2}]};
  assert.deepEqual(vectorMoveEdits([{id:'a',path:broken}],{x:20,y:4}),[]);
});
test('all compound contours constrain and move with the primary ring',()=>{
  const compound={...a,closed:true,nodes:[...a.nodes,{x:300,y:300}],contours:[[{x:999,y:50},{x:800,y:50},{x:800,y:60}]]};
  const [edit]=vectorMoveEdits([{id:'compound',path:compound}],{x:100,y:5});
  assert.equal(edit.after.nodes[0].x,101);
  assert.equal(edit.after.contours![0][0].x,1000);
  assert.equal(edit.after.contours![0][0].y,55);
  assert.equal(compound.contours[0][0].x,999);
});

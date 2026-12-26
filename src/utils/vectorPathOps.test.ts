import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pathData, validateVectorGraphic, type VectorPath } from './vectorForge';
import { closeVectorPathAt, joinVectorPaths, moveVectorHandle, openVectorPathAt } from './vectorPathOps';
import {MAX_VECTOR_PATH_NODES} from './vectorLimits';

const loop: VectorPath = {
  name:'Loop', closed:true, fill:'#000000', stroke:'#ffffff', width:2, nodes:[
    {x:0,y:0,in:[0,20],out:[20,0]},
    {x:30,y:0,in:[24,0],out:[30,10]},
    {x:30,y:30,in:[30,20],out:[20,20]},
  ],
};

test('opening at chosen anchor preserves every cubic; closing restores original connectivity without degenerate bridge',()=>{
  const result=openVectorPathAt(loop,1);
  const expected='M 30 0 C 30 10 30 20 30 30 C 20 20 0 20 0 0 C 20 0 24 0 30 0';
  assert.equal(pathData(result),expected);
  assert.equal(pathData(closeVectorPathAt(result,'end')), expected+' Z');
  assert.equal(result.fill,'none');
  assert.equal(loop.nodes.length,3);
  assert.equal(closeVectorPathAt(result,'start').nodes.length,3);
});

test('closing from end adds just a straight edge; unused endpoint handles cannot bend it',()=>{
  const original={...loop,closed:false,fill:'none'};
  assert.equal(pathData(closeVectorPathAt(original,'end')),
    'M 30 30 L 0 0 C 20 0 24 0 30 0 C 30 10 30 20 30 30 Z');
  assert.equal(pathData(closeVectorPathAt(original,'start')),
    'M 0 0 C 20 0 24 0 30 0 C 30 10 30 20 30 30 L 0 0 Z');
});

const a:VectorPath={...loop,closed:false,fill:'none',nodes:[
  {x:10,y:20,in:[5,5],out:[15,0]},{x:30,y:27,in:[24,20],out:[99,99]},
]};
const b:VectorPath={...a,name:'Another',stroke:'#111111',nodes:[
  {x:55,y:27,in:[50,25],out:[60,20]},{x:70,y:25,in:[61,28],out:[99,99]},
]};

test('joining reversed paths swaps control handles but never changes old cubic curves',()=>{
  const result=joinVectorPaths(a,'start',b,'end');
  assert.equal(pathData(result),'M 30 27 C 24 20 15 0 10 20 L 70 25 C 61 28 60 20 55 27');
  assert.equal(result.stroke,a.stroke);
  assert.equal(a.nodes[0].x,10);
  assert.equal(b.nodes[0].x,55);
});
test('exact coincidence welds anchors; near coincidence inserts a real bridge',()=>{
  const first={x:30,y:27,out:[60,20] as [number,number]};
  const coincident={...b,nodes:[first,b.nodes[1]]};
  assert.equal(pathData(joinVectorPaths(a,'end',coincident,'start')),
    'M 10 20 C 15 0 24 20 30 27 C 60 20 61 28 70 25');
  const near={...b,nodes:[{...first,x:30.01},b.nodes[1]]};
  assert.match(pathData(joinVectorPaths(a,'end',near,'start')),/ L 30.01 27 C /);
});
test('corner, smooth and symmetric are exact distinct behaviors',()=>{
  assert.deepEqual(moveVectorHandle(loop,1,'out',[40,0],'corner').nodes[1].in,[24,0]);
  assert.deepEqual(moveVectorHandle(loop,1,'out',[30,10],'smooth').nodes[1].in,[30,-6]);
  assert.deepEqual(moveVectorHandle(loop,1,'out',[30,10],'symmetric').nodes[1].in,[30,-10]);
  assert.deepEqual(moveVectorHandle(loop,1,'out',[30,0],'symmetric').nodes[1].in,[30,0]);
  assert.throws(()=>moveVectorHandle(loop,1,'out',[30,0],'smooth'),/direction/);
  assert.deepEqual(loop.nodes[1].out,[30,10]);
});
test('path limits, wrong path kinds and outbound handles fail closed',()=>{
  // The validator permits 320 anchors; opening a 319-anchor closed
  // contour adds exactly one seam anchor and must still validate.
  const ring=(count:number)=>Array.from({length:count},(_,i)=>({x:500+200*Math.cos(i*2*Math.PI/count),y:500+200*Math.sin(i*2*Math.PI/count)}));
  const near={...loop,nodes:ring(MAX_VECTOR_PATH_NODES-1)};
  const opened=openVectorPathAt(near,0);
  assert.equal(opened.nodes.length,MAX_VECTOR_PATH_NODES);
  assert.equal(validateVectorGraphic({title:'Opened detailed ring',paths:[opened]}).paths[0].nodes.length,MAX_VECTOR_PATH_NODES);
  const full={...loop,nodes:ring(MAX_VECTOR_PATH_NODES)},snapshot=JSON.stringify(full);
  assert.equal(validateVectorGraphic({title:'Full ring',paths:[full]}).paths[0].nodes.length,MAX_VECTOR_PATH_NODES);
  assert.throws(()=>openVectorPathAt(full,0),/limits/);
  assert.equal(JSON.stringify(full),snapshot);
  assert.throws(()=>joinVectorPaths(a,'end',a,'start'),/distinct/);
  assert.throws(()=>closeVectorPathAt(a,'end'),/limits/);
  assert.throws(()=>moveVectorHandle(a,0,'in',[0,0],'corner'),/adjacent/);
  assert.throws(()=>moveVectorHandle(loop,1,'out',[2000,2000],'symmetric'),/limits/);
  assert.equal(validateVectorGraphic({title:'Ops result',paths:[joinVectorPaths(a,'end',b,'start')]}).paths.length,1);
});

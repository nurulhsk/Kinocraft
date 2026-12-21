import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pathData,type VectorPath} from './vectorForge';
import {appendVectorPenNode,beginVectorPen,moveVectorPen,vectorPenNode,MAX_PEN_ANCHORS} from './vectorPen';

test('click or slight screen movement places a precise corner, even when zoomed out',()=>{
  const g=beginVectorPen(1,[100.125,200.875],[50,50]);
  assert.deepEqual(vectorPenNode(moveVectorPen(g,1,[150,220],[53,51])),{x:100.125,y:200.875});
});
test('drag produces mirrored controls independently of zoom and never consumes pressure',()=>{
  const g=beginVectorPen(22,[100,200],[50,50]);
  const next=moveVectorPen(g,22,[120,230],[54,50]);
  assert.deepEqual(vectorPenNode(next),{x:100,y:200,in:[80,170],out:[120,230]});
  assert.strictEqual(moveVectorPen(next,24,[500,500],[60,60]),next);
});
test('mirrored control bounds keep a single tangent at the edge',()=>{
  const g=beginVectorPen(2,[-20,1001],[0,0]);
  const node=vectorPenNode(moveVectorPen(g,2,[4000,3000],[4,0]));
  assert.deepEqual(node,{x:0,y:1000,in:[-1000,500],out:[1000,1500]});
});
test('drawing preview renders a real cubic and does not change committed anchors',()=>{
  const g=beginVectorPen(1,[110,120],[0,0]);
  const node=vectorPenNode(moveVectorPen(g,1,[130,150],[10,10]));
  const committed=[{x:0,y:0,out:[10,15] as [number,number]}];
  const draft=appendVectorPenNode(committed,node)!;
  const path:VectorPath={name:'Pen',closed:false,nodes:draft,fill:'none',stroke:'#ffffff',width:1};
  assert.equal(pathData(path),'M 0 0 C 10 15 90 90 110 120');
  assert.equal(committed.length,1);
});
test('rejects degenerate duplicate anchors and cap overflow without mutation',()=>{
  const anchor={x:12,y:25};
  assert.equal(appendVectorPenNode([anchor],{...anchor,in:[12,10]}),undefined);
  assert.equal(appendVectorPenNode(Array(MAX_PEN_ANCHORS).fill(anchor),{x:20,y:20}),undefined);
  assert.doesNotThrow(()=>vectorPenNode(moveVectorPen(beginVectorPen(1,[0,0],[0,0]),1,[0,0],[4,4])));
});

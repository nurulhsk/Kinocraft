import assert from 'node:assert/strict';
import test from 'node:test';
import {planVectorStraightRepair as plan,planVectorStraightRepairInGraphic,straightRepairRestriction} from './vectorStraightPathRepair';
import {createVectorHistory,vectorHistoryReducer} from './vectorHistory';
import type {VectorGraphic,VectorPath} from './vectorForge';
const stroke:VectorPath={name:'Straight stroke',closed:false,fill:'none',stroke:'#114455',width:6,
  shadow:{color:'#110000',blur:9,offsetX:4,offsetY:6,opacity:.4},
  nodes:[{x:100,y:100},{x:125,y:101},{x:150,y:102},{x:175,y:101},{x:200,y:100}]};
test('source and paint stay exact, own selected anchor survives, and tolerance changes measured output',()=>{
  const text=JSON.stringify(stroke);
  const zero=plan(stroke,0,2), loose=plan(stroke,3,0), selected=plan(stroke,3,2);
  assert.ok(loose.removedCount>zero.removedCount);
  assert.deepEqual([loose.after.nodes.length,selected.after.nodes.length,selected.selectedAnchor],[2,3,1]);
  assert.deepEqual(selected.after.nodes[1],stroke.nodes[2]);
  assert.equal(selected.after.shadow,stroke.shadow);
  assert.ok(loose.maxDeviation>0&&loose.maxDeviation<=3);
  assert.equal(JSON.stringify(stroke),text);
});
test('curve, dash and compound paths are left intact and invalid tolerances fail',()=>{
  const curved={...stroke,nodes:[{...stroke.nodes[0],out:[150,160] as [number,number]},...stroke.nodes.slice(1)]};
  const dashed={...stroke,strokeStyle:{dash:[3,6]}};
  const closed:VectorPath={...stroke,closed:true,fill:'#112233',nodes:[{x:20,y:20},{x:200,y:20},{x:200,y:200},{x:20,y:200}],
    contours:[[{x:60,y:60},{x:100,y:60},{x:80,y:100}]],fillRule:'evenodd'};
  for(const source of [curved,dashed,closed]){
    const before=JSON.stringify(source);
    assert.ok(straightRepairRestriction(source));
    assert.throws(()=>plan(source,8,0));
    assert.equal(JSON.stringify(source),before);
  }
  assert.throws(()=>plan(stroke,25,0),/0 to 24/);
});

test('one workspace Undo restores the original geometry, paint, selection and unrelated clip; redo is exact',()=>{
  const painted:VectorPath={...stroke,stroke:'none',width:0,paintStack:[{kind:'stroke',stroke:'#114455',width:6}]};
  const window:VectorPath={...painted,name:'Mask',closed:true,nodes:[{x:100,y:360},{x:200,y:360},{x:200,y:480}]};
  const linkedPaint:VectorPath={...stroke,shadow:undefined,name:'Masked paint'};
  const graphic:VectorGraphic={title:'Workspace',paths:[painted,linkedPaint,window],clips:[{source:2,target:1,rule:'evenodd'}]};
  const initial={graphic,selection:{path:0,node:2,contour:0}};
  const output=planVectorStraightRepairInGraphic(graphic,0,3,2);
  assert.equal(output.selectedAnchor,1);
  assert.deepEqual(output.after.paintStack,painted.paintStack);
  assert.equal(output.graphic.paths[1],linkedPaint);
  assert.equal(output.graphic.paths[2],window);
  assert.deepEqual(output.graphic.clips,graphic.clips);
  const history=vectorHistoryReducer(createVectorHistory(initial),{type:'replace',snapshot:{graphic:output.graphic,selection:{path:0,node:output.selectedAnchor,contour:0}}});
  assert.equal(history.past.length,1);
  const undo=vectorHistoryReducer(history,{type:'undo'});
  assert.deepEqual(undo.now,initial);assert.equal(undo.past.length,0);
  const redo=vectorHistoryReducer(undo,{type:'redo'});
  assert.deepEqual(redo.now,history.now);
  for(const i of [1,2])assert.throws(()=>planVectorStraightRepairInGraphic(graphic,i,3,0),/linked to a clip/);
});
test('dash inside paint stack is refused even when legacy stroke fields are empty',()=>{
  const dashed:VectorPath={...stroke,stroke:'none',width:0,paintStack:[{kind:'stroke',stroke:'#114455',width:6,strokeStyle:{dash:[3,6]}}]};
  assert.match(straightRepairRestriction(dashed),/Remove dashes/);
});

test('hidden, locked and live-rounded paths are not modified by simplification',()=>{
  const [locked,hidden,rounded]=[{...stroke,locked:true},{...stroke,hidden:true},{...stroke,cornerRadius:4}];
  for(const item of [locked,hidden,rounded])assert.throws(()=>plan(item,3,0),/before simplifying/);
});

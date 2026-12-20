import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {applyVectorGroupMove,vectorGroupMovePlan} from './vectorGroupMove';
import {vectorMoveEdits} from './vectorDirectMove';
import {createVectorHistory,vectorHistoryReducer} from './vectorHistory';

const outline=(name:string,x:number):VectorPath=>({name,closed:true,fill:'#123456',stroke:'none',width:0,
  nodes:[{x,y:100,out:[x+3,105]},{x:x+30,y:100},{x:x+30,y:130}]});
const graphic:VectorGraphic={title:'Scope',paths:[outline('Target 1',120),outline('Second mask target',300),outline('Mask',100),outline('Unrelated',800)],
  clips:[{target:0,source:2},{target:1,source:2}]};

test('selecting a target or shared mask includes the full linked mask component, not unrelated art',()=>{
  assert.deepEqual(vectorGroupMovePlan(graphic,[0]),{ids:[0,1,2],added:[1,2]});
  assert.deepEqual(vectorGroupMovePlan(graphic,[2,3]),{ids:[0,1,2,3],added:[0,1]});
  assert.deepEqual(vectorGroupMovePlan(graphic,[0,0,1,2]),{ids:[0,1,2],added:[]});
  assert.equal(vectorGroupMovePlan(graphic,[9]),undefined);
});

test('group commit moves linked mask and targets with exact offsets, preserving clip links and unrelated paths',()=>{
  const ids=[0,1,2];
  const edits=vectorMoveEdits(ids.map(id=>({id,path:graphic.paths[id]})),{x:40,y:-12});
  const after=applyVectorGroupMove(graphic,ids,edits)!;
  assert.strictEqual(after.clips,graphic.clips);
  assert.strictEqual(after.paths[3],graphic.paths[3]);
  assert.deepEqual(after.paths.slice(0,3).map(p=>p.nodes[0].x),[160,340,140]);
  assert.deepEqual(after.paths[2].nodes[0].out,[143,93]);
  assert.equal(graphic.paths[0].nodes[0].x,120);
});

test('incomplete, duplicated, out-of-scope and stale edits never partly commit',()=>{
  const ids=[0,1,2];
  const changes=vectorMoveEdits(ids.map(id=>({id,path:graphic.paths[id]})),{x:5,y:7});
  assert.equal(applyVectorGroupMove(graphic,[0,1],changes.slice(0,2)),undefined);
  assert.equal(applyVectorGroupMove(graphic,ids,[changes[0],changes[0],changes[1]]),undefined);
  assert.equal(applyVectorGroupMove(graphic,ids,[changes[0],changes[1],{...changes[2],id:3}]),undefined);
  const stale={...graphic,paths:[graphic.paths[0],{...graphic.paths[1]},...graphic.paths.slice(2)]};
  assert.equal(applyVectorGroupMove(stale,ids,changes),undefined);
});

test('one guarded history update undoes and redoes the entire linked batch',()=>{
  const ids=[0,1,2],selection={path:0,node:1,contour:0};
  const edits=vectorMoveEdits(ids.map(id=>({id,path:graphic.paths[id]})),{x:25,y:0});
  const after=applyVectorGroupMove(graphic,ids,edits)!;
  const initial=createVectorHistory({graphic,selection});
  const moved=vectorHistoryReducer(initial,{type:'update',apply:old=>old.graphic===graphic?{...old,graphic:after}:old});
  assert.equal(moved.past.length,1);
  assert.strictEqual(moved.now.graphic,after);
  const restored=vectorHistoryReducer(moved,{type:'undo'});
  assert.strictEqual(restored.now.graphic,graphic);
  assert.deepEqual(restored.now.selection,selection);
  assert.strictEqual(vectorHistoryReducer(restored,{type:'redo'}).now.graphic,after);
});

test('temporary move rejects a locked mask and cannot move only some of its linked artwork',()=>{
  const ids=[0,1,2];
  const locked={...graphic,paths:graphic.paths.map((p,i)=>i===1?{...p,locked:true}:p)};
  const edits=vectorMoveEdits(ids.map(id=>({id,path:locked.paths[id]})),{x:25,y:0});
  assert.equal(applyVectorGroupMove(locked,ids,edits),undefined);
});

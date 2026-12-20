import test from 'node:test';
import assert from 'node:assert/strict';
import {applyVectorRepeat,previewVectorRepeat,type RepeatGrid} from './vectorRepeat';
import type {VectorGraphic} from './vectorForge';
const p={name:'Rounded shape',closed:true,fill:'#445566',stroke:'#112233',width:3,nodes:[{x:300,y:300,out:[330,280] as [number,number]},{x:400,y:300,in:[380,280] as [number,number]},{x:350,y:400}]};
const doc:VectorGraphic={title:'Repeat',paths:[p]};
const plan:RepeatGrid={rows:2,columns:3,columnStep:{x:130,y:0},rowStep:{x:0,y:150}};
test('preview creates row-major grid ghosts but never touches the working document',()=>{
 const snapshot=structuredClone(doc), result=previewVectorRepeat(doc,0,plan);
 assert.ok(result.ok);assert.deepEqual(result.ghosts.map(g=>[g.row,g.column,g.path.nodes[0].x,g.path.nodes[0].y]),[[0,1,430,300],[0,2,560,300],[1,0,300,450],[1,1,430,450],[1,2,560,450]]);
 assert.deepEqual(doc,snapshot);
});
test('incremental rotation/scale transform absolute cubic handles coherently',()=>{
 const op:RepeatGrid={rows:1,columns:3,columnStep:{x:100,y:0,rotation:90,scale:.5},rowStep:{x:0,y:0},pivot:[300,300]};
 const r=previewVectorRepeat(doc,0,op);assert.ok(r.ok);
 assert.deepEqual(r.ghosts[0].path.nodes[0],{x:400,y:300,out:[410,315]});
 assert.deepEqual(r.ghosts[1].path.nodes[0],{x:500,y:300,out:[492.5,305]});
 assert.equal(r.ghosts[0].path.closed,true);assert.equal(r.ghosts[0].path.fill,p.fill);
});
test('commit appends editable copies, preserves original order and strips stale row identity',()=>{
 const named={...doc,paths:[{...p,pathId:'path-source'}]};
 const r=applyVectorRepeat(named,0,plan);assert.ok(r.ok);
 assert.equal(r.graphic.paths[0],named.paths[0]);assert.deepEqual(r.addedIndices,[1,2,3,4,5]);
 assert.notEqual(r.graphic.paths[1].nodes,p.nodes);assert.equal(r.graphic.paths[1].pathId,undefined);
});
test('invalid cell or cap rejects all and reports location without partial ghosts',()=>{
 const before=structuredClone(doc);
 const r=previewVectorRepeat(doc,0,{...plan,columnStep:{x:400,y:0}});
 assert.deepEqual(r,{ok:false,message:'Repeat at row 1, column 3 is outside editable geometry limits.'});
 assert.equal(applyVectorRepeat(doc,0,{...plan,rows:10,columns:10}).ok,false);
 assert.equal(applyVectorRepeat({...doc,paths:[{...p,locked:true} as typeof p]},0,plan).ok,false);
 assert.deepEqual(doc,before);
});
test('repeating a compound preserves fill rule and transforms secondary contours',()=>{
 const ring={...p,fillRule:'evenodd' as const,contours:[[{x:330,y:320},{x:370,y:320},{x:350,y:360}]]};
 const r=previewVectorRepeat({...doc,paths:[ring]},0,{...plan,rows:1,columns:2});
 assert.ok(r.ok);assert.equal(r.ghosts[0].path.fillRule,'evenodd');
 assert.deepEqual(r.ghosts[0].path.contours?.[0][0],{x:460,y:320});
});
test('repeat cannot create unclipped duplicates from either end of a clip; unrelated repeats keep the links',()=>{
 const other={...p,name:'Free path'},mask={...p,name:'Mask',fill:'none',stroke:'none',width:0};
 const clipped:VectorGraphic={title:'Repeat and clips',paths:[p,mask,other],clips:[{target:0,source:1}]};
 const before=structuredClone(clipped);
 for(const index of [0,1]){
  const r=previewVectorRepeat(clipped,index,plan),applied=applyVectorRepeat(clipped,index,plan);
  assert.equal(r.ok,false);assert.equal(applied.ok,false);
  if(!r.ok)assert.match(r.message,/clipped artwork or its mask/);
 }
 const r=applyVectorRepeat(clipped,2,plan);
 assert.ok(r.ok);assert.equal(r.graphic.paths.length,8);assert.deepEqual(r.graphic.clips,clipped.clips);
 assert.deepEqual(clipped,before);
});

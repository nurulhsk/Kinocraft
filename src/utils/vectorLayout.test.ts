import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutVectorPaths,vectorGeometryBounds} from './vectorLayout';
import type {VectorGraphic,VectorPath} from './vectorForge';
const straight=(x:number,y:number,width:number):VectorPath=>({name:'line',closed:false,fill:'none',stroke:'#ffffff',width:5,nodes:[{x,y},{x:x+width,y:y+20}]});
const g:VectorGraphic={title:'Art',paths:[straight(100,50,100),straight(390,150,40),straight(800,300,90)]};
test('cubic extrema exclude unreachable control points and include closed segment',()=>{
 const p=straight(200,400,200);p.nodes=[{x:200,y:400,out:[200,0]}, {x:400,y:400,in:[400,0]}];
 assert.deepEqual(vectorGeometryBounds(p),{left:200,right:400,top:100,bottom:400});
 p.closed=true;p.nodes.push({x:300,y:400,out:[300,800]});p.nodes[0].in=[200,800];
 assert.deepEqual(vectorGeometryBounds(p),{left:200,right:400,top:100,bottom:700});
});
test('canvas align centers measured geometry and retains original layer order',()=>{
 const snapshot=structuredClone(g);
 const r=layoutVectorPaths(g,[1],{kind:'align',axis:'x',edge:'center',to:'canvas'});
 assert.ok(r.ok);assert.equal(r.graphic.paths[1].nodes[0].x,480);
 assert.equal(r.graphic.paths[0],g.paths[0]);assert.deepEqual(g,snapshot);
});
test('align selected vertically to selection edges',()=>{
 const r=layoutVectorPaths(g,[0,2],{kind:'align',axis:'y',edge:'end',to:'selection'});
 assert.ok(r.ok);assert.equal(r.graphic.paths[0].nodes[1].y,320);assert.equal(r.graphic.paths[1],g.paths[1]);
});
test('equal distribution uses visible edge distances without moving endpoint paths',()=>{
 const r=layoutVectorPaths(g,[2,0,1,1],{kind:'distribute',axis:'x'});
 assert.ok(r.ok);assert.equal(r.graphic.paths[1].nodes[0].x,480);
 assert.equal(r.graphic.paths[0],g.paths[0]);assert.equal(r.graphic.paths[2],g.paths[2]);
});
test('boundary failures and invalid selections never publish partial edits',()=>{
 const p=straight(200,200,100);
 p.nodes[0].in=[-990,500];
 const graphic={...g,paths:[g.paths[0],p]};
 const snapshot=structuredClone(graphic);
 assert.equal(layoutVectorPaths(graphic,[0,1],{kind:'align',axis:'x',edge:'start',to:'canvas'}).ok,false);
 assert.equal(layoutVectorPaths(graphic,[0,2],{kind:'align',axis:'x',edge:'start',to:'canvas'}).ok,false);
 assert.equal(layoutVectorPaths(g,[1,2],{kind:'distribute',axis:'y'}).ok,false);
 assert.deepEqual(graphic,snapshot);
});

test('clip source and target are both rejected before any partial alignment or distribution',()=>{
 const graphic:VectorGraphic={...g,paths:[...g.paths,{...g.paths[0],name:'Mask',closed:true,nodes:[{x:100,y:50},{x:200,y:50},{x:150,y:200}],stroke:'none',locked:true}],clips:[{source:3,target:0,rule:'evenodd'}]};
 const before=structuredClone(graphic);
 for(const i of [0,3]){
  const align=layoutVectorPaths(graphic,[1,i],{kind:'align',axis:'x',edge:'end',to:'canvas'});
  assert.equal(align.ok,false);if(!align.ok)assert.match(align.message,/Remove its clip link/);
  const distribute=layoutVectorPaths(graphic,[1,2,i],{kind:'distribute',axis:'x'});
  assert.equal(distribute.ok,false);
 }
 assert.deepEqual(graphic,before);
});
test('unrelated paths still align while preserving locked mask, target and group identities',()=>{
 const paths=g.paths.map((p,i)=>({...p,pathId:'p'+i}));
 const clips=[{source:2,target:0,rule:'evenodd' as const}],groups=[{id:'group',name:'Named group',members:['p0','p1']}];
 const graphic:VectorGraphic={...g,paths,clips,groups};
 const after=layoutVectorPaths(graphic,[1],{kind:'align',axis:'x',edge:'end',to:'canvas'});
 assert.ok(after.ok);assert.equal(after.graphic.paths[1].nodes.at(-1)?.x,1000);
 assert.equal(after.graphic.paths[0],paths[0]);assert.equal(after.graphic.paths[2],paths[2]);
 assert.equal(after.graphic.clips,clips);assert.equal(after.graphic.groups,groups);
});

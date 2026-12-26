import {MAX_VECTOR_PATHS} from './vectorLimits';
import test from 'node:test';
import assert from 'node:assert/strict';
import {cutVectorPolygonWithKnife as cut,defaultVectorKnifeLine as line} from './vectorKnife';
import type {VectorGraphic,VectorPath} from './vectorForge';

const points=(pairs:number[][])=>pairs.map(([x,y])=>({x,y}));
const simple:VectorPath={name:'Cut this shape',closed:true,fill:'#4477aa',stroke:'none',width:0,
  nodes:points([[100,100],[500,100],[500,500],[380,500],[380,220],[220,220],[220,500],[100,500]])};
const rect={...simple,name:'Untouched paint',nodes:points([[620,400],[820,400],[820,600],[620,600]])};
const window={...rect,name:'Untouched mask',fill:'none',nodes:points([[650,430],[790,430],[790,590],[650,590]])};
const drawing:VectorGraphic={title:'Knife drawing',paths:[simple,rect,window],clips:[{target:1,source:2,rule:'evenodd'}]};
const area=(p:VectorPath)=>p.nodes.reduce((s,a,i)=>{const b=p.nodes[(i+1)%p.nodes.length];return s+a.x*b.y-a.y*b.x;},0)/2;
const cutAreas=(r:ReturnType<typeof cut>)=>r.pieceIndices.map(i=>Math.abs(area(r.graphic.paths[i]))).sort((a,b)=>a-b);

test('finite knife crosses both concave arms and yields 3 exact editable polygons without cutting the gap',()=>{
  const before=JSON.stringify(drawing);
  assert.deepEqual(line(simple),[[60,300],[540,300]]);
  const result=cut(drawing,0,line(simple));
  assert.deepEqual(result.seams,[[[100,300],[220,300]],[[380,300],[500,300]]]);
  assert.deepEqual(cutAreas(result),[24000,24000,67200]);
  assert.equal(result.graphic.paths.slice(0,3).every(p=>p.closed&&p.nodes.every(n=>!n.in&&!n.out)),true);
  assert.strictEqual(result.graphic.paths[3],rect);assert.strictEqual(result.graphic.paths[4],window);
  assert.deepEqual(result.graphic.clips,[{target:3,source:4,rule:'evenodd'}]);
  assert.equal(JSON.stringify(drawing),before);
});
test('a short finite blade cuts only the completely crossed arm, and rejects stopping in filled paint',()=>{
  const cutOne=cut(drawing,0,[[70,300],[250,300]]);
  assert.deepEqual(cutOne.seams,[[[100,300],[220,300]]]);
  assert.deepEqual(cutAreas(cutOne),[24000,91200]);
  assert.throws(()=>cut(drawing,0,[[70,300],[490,300]]),/stops inside/);
  assert.throws(()=>cut(drawing,0,[[250,320],[340,320]]),/does not fully cross/);
});
test('reversed polygon and reversed knife retain physical loci and reverse original winding only',()=>{
  const reverse={...drawing,paths:[{...simple,nodes:[...simple.nodes].reverse()},rect,window]};
  const cutReverse=cut(reverse,0,[[540,300],[60,300]]);
  assert.deepEqual(cutAreas(cutReverse),[24000,24000,67200]);
  assert.ok(cutReverse.pieceIndices.every(i=>area(cutReverse.graphic.paths[i])<0));
  assert.deepEqual(cutReverse.seams,[[[500,300],[380,300]],[[220,300],[100,300]]]);
});
test('rejects vertex grazes, malformed endpoints, compound/round/curve shapes, and linked mask or target',()=>{
  assert.throws(()=>cut(drawing,0,[[60,220],[540,220]]),/touches a corner/);
  assert.throws(()=>cut(drawing,0,[[-2,300],[540,300]]),/inside the 0–1000/);
  assert.throws(()=>cut(drawing,0,[[60,300],[60,300]]),/distinct points/);
  for(const index of [1,2])assert.throws(()=>cut(drawing,index,[[60,300],[540,300]]),/linked to a clip/);
  const round={...simple,cornerRadius:10}, compound={...simple,contours:[points([[150,150],[180,150],[160,180]])]};
  const curved={...simple,nodes:[{...simple.nodes[0],out:[140,100] as [number,number]},...simple.nodes.slice(1)]};
  for(const p of [round,compound,curved])assert.throws(()=>cut({...drawing,paths:[p,rect,window]},0,line(p)),/straight edges|without compound/);
});
test('no solution for crossing polygon, output path budget, or conversion of paint not supported by knife',()=>{
  const crossing={...simple,nodes:points([[100,100],[500,500],[500,100],[100,500]])};
  assert.throws(()=>cut({...drawing,paths:[crossing,rect,window]},0,line(simple)),/simple polygon|crossing/);
  const crowded={title:'Crowded',paths:[simple,...Array.from({length:MAX_VECTOR_PATHS-1},()=>rect)]};
  assert.throws(()=>cut(crowded,0,line(simple)),new RegExp(`${MAX_VECTOR_PATHS}-path`));
  assert.throws(()=>cut({...drawing,paths:[{...simple,stroke:'#115566',width:4},rect,window]},0,line(simple)),/Outline or remove/);
  assert.throws(()=>cut({...drawing,paths:[{...simple,gradient:{from:'#112233',to:'#335577',angle:45}},rect,window]},0,line(simple)),/solid fills/);
});

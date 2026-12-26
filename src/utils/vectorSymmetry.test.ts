import {MAX_VECTOR_PATHS} from './vectorLimits';
import test from 'node:test';
import assert from 'node:assert/strict';
import {cloneVectorSymmetry as clone} from './vectorSymmetry';
import type {VectorGraphic,VectorNode,VectorPath} from './vectorForge';
const path:VectorPath={name:'Leaf',closed:true,fill:'#241233',stroke:'#ffffff',width:4,
  gradient:{kind:'linear',angle:31,stops:[{offset:0,color:'#551122'},{offset:1,color:'#775544'}]},
  strokeStyle:{dash:[3,7]},
  nodes:[{x:400,y:300,out:[420,280]},{x:500,y:400,in:[510,360]},{x:400,y:450}],
};
const graphic:VectorGraphic={title:'Ornament',paths:[path,{...path,name:'Keep me'}]};
function approxNodes(nodes:VectorNode[]) {
  return JSON.parse(JSON.stringify(nodes,(_k,v)=>typeof v==='number'?Math.round(v*1e7)/1e7:v));
}
test('arbitrary diagonal reflection applies to anchors and cubic handles with no index reversal',()=>{
  const result=clone(graphic,0,{kind:'reflect',axis:[[0,0],[1000,1000]]});
  assert.deepEqual(result.cloneIndices,[1]);
  assert.strictEqual(result.graphic.paths[0],path);
  assert.strictEqual(result.graphic.paths[2],graphic.paths[1]);
  assert.deepEqual(approxNodes(result.graphic.paths[1].nodes),[
    {x:300,y:400,out:[280,420]},{x:400,y:500,in:[360,510]},{x:450,y:400},
  ]);
  const reverse=clone(graphic,0,{kind:'reflect',axis:[[1000,1000],[0,0]]});
  assert.deepEqual(approxNodes(reverse.graphic.paths[1].nodes),approxNodes(result.graphic.paths[1].nodes));
});
test('axis-aligned reflection and clockwise screen rotation reuse existing Vector Forge transforms',()=>{
  const v=clone(graphic,0,{kind:'reflect',axis:[[500,100],[500,400]]}).graphic.paths[1];
  assert.deepEqual(v.nodes[0],{x:600,y:300,out:[580,280]});
  const h=clone(graphic,0,{kind:'reflect',axis:[[100,500],[400,500]]}).graphic.paths[1];
  assert.deepEqual(h.nodes[0],{x:400,y:700,out:[420,720]});
  const r=clone(graphic,0,{kind:'radial',pivot:[500,500],sectors:4});
  assert.deepEqual(r.cloneIndices,[1,2,3]);
  assert.deepEqual(r.cloneIndices.map(i=>approxNodes([r.graphic.paths[i].nodes[0]])[0]),[
    {x:700,y:400,out:[720,420]},{x:600,y:700,out:[580,720]},{x:300,y:600,out:[280,580]},
  ]);
});
test('retains paint and deep-detaches editable geometry, dash arrays and gradient stops per copy',()=>{
  const result=clone(graphic,0,{kind:'radial',pivot:[500,500],sectors:3});
  const first=result.graphic.paths[1], second=result.graphic.paths[2];
  assert.deepEqual(first.gradient,path.gradient);
  first.nodes[0].out![0]=0;
  first.strokeStyle!.dash![0]=9;
  if(first.gradient&&first.gradient.kind)first.gradient.stops[0].color='#000000';
  assert.equal(path.nodes[0].out![0],420);
  assert.notEqual(second.nodes[0].out![0],0);
  assert.deepEqual(second.strokeStyle?.dash,[3,7]);
  assert.deepEqual(second.gradient,path.gradient);
});
test('any out-of-bounds output aborts atomically, and document limit includes original and all clones',()=>{
  const initial=JSON.stringify(graphic);
  const edge:VectorGraphic={...graphic,paths:[{...path,nodes:[{x:900,y:970,out:[910,975]},{x:925,y:960},{x:920,y:970}]}]};
  assert.throws(()=>clone(edge,0,{kind:'radial',pivot:[950,970],sectors:4}),/outside the artboard/);
  const crowded={...graphic,paths:Array.from({length:MAX_VECTOR_PATHS-1},()=>path)};
  assert.equal(clone(crowded,0,{kind:'reflect',axis:[[500,0],[500,1000]]}).graphic.paths.length,MAX_VECTOR_PATHS);
  assert.throws(()=>clone(crowded,0,{kind:'radial',pivot:[500,500],sectors:3}),new RegExp(`${MAX_VECTOR_PATHS}-path`));
  assert.throws(()=>clone(graphic,0,{kind:'reflect',axis:[[500,500],[500,500]]}),/distinct/);
  assert.throws(()=>clone(graphic,0,{kind:'radial',pivot:[500,500],sectors:2.5}),/sectors/);
  const handle={...graphic,paths:[{...path,nodes:[{...path.nodes[0],out:[2000,0] as [number,number]},...path.nodes.slice(1)]}]};
  assert.throws(()=>clone(handle,0,{kind:'reflect',axis:[[0,0],[0,1000]]}),/anchor|handle/);
  const handleOnly={...graphic,paths:[{...path,nodes:[{...path.nodes[0],out:[2000,0] as [number,number]},...path.nodes.slice(1)]}]};
  assert.throws(()=>clone(handleOnly,0,{kind:'reflect',axis:[[400,0],[400,1000]]}),/handle/);
  assert.equal(JSON.stringify(graphic),initial);
});
test('diagonal and radial copies transform every real compound ring and keep independent radial paint and lighting',()=>{
  const compound:VectorPath={...path,fillRule:'evenodd',contours:[[{x:420,y:380,out:[430,380]},{x:439,y:397},{x:420,y:412}]],
    gradient:{kind:'radial',centerX:43,centerY:44,radius:48,stops:[{offset:0,color:'#334455'},{offset:1,color:'#778899'}]},
    shadow:{color:'#101923',offsetX:12,offsetY:18,blur:12,opacity:.42},glow:{mode:'outer',color:'#ffe2a1',radius:9,opacity:.55},
    appearance:{opacity:.7,blendMode:'screen'}};
  const g={...graphic,paths:[compound]};
  const diagonal=clone(g,0,{kind:'reflect',axis:[[0,0],[1000,1000]]}).graphic.paths[1];
  const radial=clone(g,0,{kind:'radial',pivot:[500,500],sectors:4}).graphic.paths[1];
  assert.deepEqual(approxNodes(diagonal.contours![0]),[{x:380,y:420,out:[380,430]},{x:397,y:439},{x:412,y:420}]);
  assert.deepEqual(approxNodes(radial.contours![0]),[{x:620,y:420,out:[620,430]},{x:603,y:439},{x:588,y:420}]);
  for(const p of [diagonal,radial]){
    assert.equal(p.fillRule,'evenodd');
    assert.deepEqual(p.gradient,compound.gradient);
    assert.deepEqual(p.shadow,compound.shadow);
    assert.deepEqual(p.glow,compound.glow);
    assert.deepEqual(p.appearance,compound.appearance);
    assert.notStrictEqual(p.gradient,compound.gradient);
    assert.notStrictEqual(p.shadow,compound.shadow);
    assert.notStrictEqual(p.glow,compound.glow);
  }
  diagonal.shadow!.offsetX=33;
  assert.equal(compound.shadow!.offsetX,12);
  assert.equal(radial.shadow!.offsetX,12);
});
test('a secondary contour out of the editable artboard aborts a diagonal reflection atomically',()=>{
  const filled={...path,contours:[[{x:15,y:40},{x:30,y:40},{x:30,y:90}]]};
  const g={...graphic,paths:[filled]};
  const before=JSON.stringify(g);
  assert.throws(()=>clone(g,0,{kind:'reflect',axis:[[0,100],[900,1000]]}),/outside the artboard/);
  assert.equal(JSON.stringify(g),before);
});

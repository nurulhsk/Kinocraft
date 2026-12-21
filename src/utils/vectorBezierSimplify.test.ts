import assert from 'node:assert/strict';
import test from 'node:test';
import {mergeExactVectorBezierAnchor as merge,simplifyExactVectorBezierPath as simplify} from './vectorBezierSimplify';
import {splitVectorSegment,type VectorPath} from './vectorForge';

const src:VectorPath={name:'Exact curve',closed:false,nodes:[{x:100,y:200,out:[175,10]},{x:800,y:450,in:[630,800]}],fill:'none',stroke:'#abcdef',width:2};
const near=(actual:number,expected:number,eps=1e-7)=>assert.ok(Math.abs(actual-expected)<=eps,`${actual} not near ${expected}`);
function checkCurve(after:VectorPath,before:VectorPath){
  assert.equal(after.nodes.length,before.nodes.length);
  for(const [i,a] of after.nodes.entries()){
    const b=before.nodes[i];
    near(a.x,b.x); near(a.y,b.y);
    for(const k of ['in','out'] as const){
      const aa=a[k]??[a.x,a.y],bb=b[k]??[b.x,b.y];
      near(aa[0],bb[0]);near(aa[1],bb[1]);
    }
  }
}
test('recovers exact non-midpoint subdivisions from the real Vector Forge editor implementation',()=>{
  for(const t of [.001,.13,.32,.5,.857,.999]){
    const split=splitVectorSegment(src,0,t);
    const original=JSON.stringify(split);
    const m=merge(split,1);
    near(m.splitT,t);
    assert.ok(m.maxDeviation<1e-8);
    assert.equal(m.selectedIndex,0);
    checkCurve(m.path,src);
    assert.equal(m.path.stroke,src.stroke);
    assert.equal(JSON.stringify(split),original);
  }
});
test('recovers quadratic-order and cubic-order stationary joins rather than dividing by a zero tangent',()=>{
  const stationary={...src,nodes:[{x:200,y:100,out:[400,100] as [number,number]},{x:350,y:0,in:[250,200] as [number,number]}]};
  const inflection={...src,nodes:[{x:400,y:500,out:[600,500] as [number,number]},{x:600,y:500,in:[400,500] as [number,number]}]};
  for(const b of [stationary,inflection]){
    const m=merge(splitVectorSegment(b,0,.5),1);
    near(m.splitT,.5);
    checkCurve(m.path,b);
  }
});
test('closed wrap seam merges while preserving original curve handles, winding order, and paint',()=>{
  const p:VectorPath={...src,closed:true,fill:'#dddddd',nodes:[
    {x:100,y:200,in:[40,220]},{x:800,y:450},{x:330,y:700,out:[100,650]},
  ]};
  const split=splitVectorSegment(p,2,.3);
  const last=split.nodes[split.nodes.length-1];
  const rotated={...split,nodes:[last,...split.nodes.slice(0,-1)]};
  const merged=merge(rotated,0);
  assert.equal(merged.selectedIndex,2);
  checkCurve(merged.path,p);
  assert.equal(merged.path.fill,p.fill);
});
test('iterative exact simplification removes repeated subdivisions but honors protected indices',()=>{
  let p=src;
  for(let i=0;i<8;i++)p=splitVectorSegment(p,i,.43);
  const protectedResult=simplify(p,[4]);
  assert.deepEqual(protectedResult.keptIndices,[0,4,9]);
  const result=simplify(p);
  assert.deepEqual(result.keptIndices,[0,9]);
  assert.equal(result.removedCount,8);
  assert.ok(result.errorBound<1e-7);
  checkCurve(result.path,src);
});
test('rejects different curves, tiny or ambiguous cuts, straight-only and endpoints',()=>{
  const part=splitVectorSegment(src,0,.37);
  const changed={...part,nodes:part.nodes.map((n,i)=>i===1?{...n,out:[n.out![0]+.00001,n.out![1]] as [number,number]}:n)};
  assert.throws(()=>merge(changed,1),/not a verified/);
  assert.strictEqual(simplify(changed).path,changed);
  assert.throws(()=>merge(splitVectorSegment(src,0,.000001),1),/not a verified/);
  assert.throws(()=>merge(part,0),/interior anchor/);
  const straight={...src,nodes:[{x:100,y:100},{x:200,y:200},{x:300,y:300}]};
  assert.throws(()=>merge(straight,1),/not a verified/);
});
test('random deterministic curves round-trip with a fixed max re-split verification bound',()=>{
  let seed=17;
  const r=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/0x100000000);
  for(let i=0;i<128;i++){
    const path={...src,nodes:[{x:100+r()*300,y:100+r()*300,out:[r()*800,r()*800] as [number,number]},
      {x:500+r()*400,y:500+r()*400,in:[r()*800,r()*800] as [number,number]}]};
    const t=.01+r()*.98;
    const match=merge(splitVectorSegment(path,0,t),1);
    assert.ok(match.maxDeviation<=1e-8);
    checkCurve(match.path,path);
  }
});
test('handles near the exact supported control boundary remain valid',()=>{
  const boundary={...src,nodes:[{x:20,y:30,out:[-1000,2000] as [number,number]},{x:980,y:970,in:[2000,-1000] as [number,number]}]};
  checkCurve(merge(splitVectorSegment(boundary,0,.5),1).path,boundary);
});
test('rejects actual compound path without discarding any secondary rings',()=>{
  const compound:VectorPath={...src,closed:true,nodes:[...src.nodes,{x:150,y:500}],
    contours:[[{x:200,y:400},{x:220,y:400},{x:220,y:430}]],fillRule:'evenodd'};
  const saved=JSON.stringify(compound);
  assert.throws(()=>simplify(compound),/compound paths are unchanged/);
  assert.throws(()=>merge(compound,0),/compound paths are unchanged/);
  assert.equal(JSON.stringify(compound),saved);
});

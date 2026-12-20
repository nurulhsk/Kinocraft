import assert from 'node:assert/strict';
import test from 'node:test';
import {simplifyVectorPath as simplify,type SimplifiableNode} from './vectorPathSimplify';
const point=(x:number,y:number)=>({x,y});
function distanceToSegment(p:SimplifiableNode,a:SimplifiableNode,b:SimplifiableNode) {
  const dx=b.x-a.x,dy=b.y-a.y;
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));
  return Math.hypot(p.x-a.x-dx*t,p.y-a.y-dy*t);
}
test('noisy open path simplifies within stated bounds, preserves endpoint and explicit selected anchor',()=>{
  const path=Array.from({length:21},(_,i)=>({...point(i,i===0||i===20?0:0.1*Math.sin(i)),id:i}));
  const result=simplify(path,{closed:false,tolerance:.18,preserveIndices:[10]});
  assert.deepEqual(result.keptIndices,[0,10,20]);
  assert.equal(result.removedCount,18);
  assert.ok(result.maxDeviation>0&&result.maxDeviation<=.18);
  assert.equal(result.nodes[1].id,10); assert.notStrictEqual(result.nodes[1],path[10]);
});
test('sharp closed corners survive; collinear nodes are removable with zero tolerance',()=>{
  const path=[point(0,0),point(5,0),point(10,0),point(10,5),point(10,10),point(5,10),point(0,10),point(0,5)];
  const forward=simplify(path,{closed:true,tolerance:0});
  assert.deepEqual(forward.keptIndices,[0,2,4,6]);
  assert.equal(forward.maxDeviation,0);
  const reverse=simplify([...path].reverse(),{closed:true,tolerance:8});
  assert.equal(reverse.nodes.length,5); // stable path origin plus four corners
});
test('full original chain and independent dense two-sided sampling respect tolerance',()=>{
  const path=Array.from({length:45},(_,i)=>point(i*.7,1.3*Math.sin(i/5.3)+.07*Math.cos(i*1.2)));
  const tolerance=.24;
  const result=simplify(path,{closed:false,tolerance});
  assert.ok(result.removedCount>20);
  const sample=(p:SimplifiableNode[])=>p.flatMap((a,i)=>i===p.length-1?[a]:Array.from({length:20},(_,j)=>{
    const b=p[i+1],t=j/20;return point(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
  }));
  for(const [a,b] of [[path,result.nodes],[result.nodes,path]]) for(const p of sample(a)){
    const distances=b.slice(1).map((q,i)=>distanceToSegment(p,b[i],q));
    assert.ok(Math.min(...distances)<=tolerance+1e-8);
  }
});
test('rejects malformed and curved inputs without modifying caller data',()=>{
  const nodes=Object.freeze([point(0,0),point(10,0),{...point(10,10),in:point(8,8)}] as const);
  assert.throws(()=>simplify(nodes,{closed:true,tolerance:3}),/Bézier/);
  assert.throws(()=>simplify([point(0,0),point(10,10),point(0,10),point(10,0)],{closed:true,tolerance:6}),/overlaps/);
  assert.throws(()=>simplify([point(0,0),point(10,0),point(5,0)],{closed:false,tolerance:6}),/doubles back/);
  assert.throws(()=>simplify([point(0,0),point(10,0)],{closed:false,tolerance:-1}));
  assert.equal(nodes[2].in.x,8);
});
test('keeps an otherwise removable anchor when its shortcut would cut across a closed notch',()=>{
  const path=[point(0,0),point(5,5),point(10,0),point(10,-5),point(6,-5),point(6,2),point(4,2),point(4,-5),point(0,-5)];
  const protectedOthers=path.map((_,i)=>i).filter(i=>i!==1);
  const closed=simplify(path,{closed:true,tolerance:6,preserveCornerDegrees:180,preserveIndices:protectedOthers});
  assert.equal(closed.removedCount,0);
  const control=simplify(path.slice(0,3),{closed:false,tolerance:6,preserveCornerDegrees:180});
  assert.equal(control.removedCount,1);
  assert.equal(control.maxDeviation,5);
});

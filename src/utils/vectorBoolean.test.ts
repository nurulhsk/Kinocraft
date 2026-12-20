import test from 'node:test';
import assert from 'node:assert/strict';
import {vectorBoolean,vectorBooleanFillPath,type VectorPolygon} from './vectorBoolean';
const box = (x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const area = (p: VectorPolygon) => p.reduce((sum, v, i) => {
  const n=p[(i+1)%p.length]; return sum+v.x*n.y-n.x*v.y;
},0)/2;
const sum = (p: VectorPolygon[])=>p.reduce((acc,v)=>acc+area(v),0);
function contains(p:VectorPolygon,x:number,y:number) {
  return p.every((a,i)=>{const b=p[(i+1)%p.length];return (b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x)>1e-8;});
}
test('overlap applies mathematical fill areas, gives no duplicated interiors, emits compound path',()=>{
  const a=box(0,0,10,10),b=box(6,4,8,8);
  assert.equal(sum(vectorBoolean('intersect',a,b)),24);
  assert.equal(sum(vectorBoolean('subtract',a,b)),76);
  const combined=vectorBoolean('union',a,b);
  assert.equal(sum(combined),140);
  assert.equal(combined.filter(v=>contains(v,8,6)).length,1);
  assert.equal(combined.filter(v=>contains(v,12,11)).length,1);
  assert.equal(combined.filter(v=>contains(v,13,2)).length,0);
  assert.equal((vectorBooleanFillPath(combined).match(/Z/g)??[]).length,combined.length);
});
test('containment subtraction leaves a hole, not an overlapping interior or reversed fill',()=>{
  const p=vectorBoolean('subtract',box(0,0,10,10),box(2,2,6,6));
  assert.equal(sum(p),64);
  assert.equal(p.some(v=>contains(v,5,5)),false);
  assert.equal(p.filter(v=>contains(v,1,1)).length,1);
  for(let i=0;i<p.length;i++) for(let j=i+1;j<p.length;j++) assert.deepEqual(vectorBoolean('intersect',p[i],p[j]),[]);
});
test('handles identical, disjoint, edge/point-touch, clockwise and explicit close',()=>{
  const a=box(0,0,10,10);
  const reversed=[...a].reverse(); reversed.push(reversed[0]);
  assert.equal(sum(vectorBoolean('intersect',a,reversed)),100);
  assert.deepEqual(vectorBoolean('subtract',a,reversed),[]);
  assert.equal(vectorBoolean('union',a,reversed).length,1);
  for(const other of [box(10,0,4,4),box(10,10,4,4),box(20,20,4,4)]) {
    assert.deepEqual(vectorBoolean('intersect',a,other),[]);
    assert.deepEqual(vectorBoolean('subtract',a,other),[a]);
    assert.equal(sum(vectorBoolean('union',a,other)),116);
  }
});
test('angled convex clipping preserves area identities and input immutability',()=>{
  const a=Object.freeze(box(0,0,10,10).map(p=>Object.freeze(p)));
  const b=[{x:5,y:-5},{x:15,y:5},{x:5,y:15},{x:-5,y:5}];
  assert.equal(sum(vectorBoolean('intersect',a,b)),100);
  const c=b.map(p=>({x:p.x+10,y:p.y}));
  assert.equal(sum(vectorBoolean('intersect',a,c)),25);
  assert.equal(sum(vectorBoolean('subtract',a,c)),75);
  assert.equal(sum(vectorBoolean('union',a,c)),275);
});
test('rejects unsupported or malformed polygons rather than silently faking results',()=>{
  const valid=box(0,0,10,10);
  const bad=[
    [{x:0,y:0},{x:10,y:0},{x:5,y:5},{x:10,y:10},{x:0,y:10}],
    [{x:0,y:0},{x:10,y:10},{x:0,y:10},{x:10,y:0}],
    [{x:0,y:0},{x:1,y:0},{x:2,y:0}],
    [{x:0,y:0},{x:1,y:0},{x:1,y:0},{x:0,y:1}],
    [{x:0,y:0},{x:Infinity,y:0},{x:0,y:1}],
    box(200_000,0,1,1),
    Array.from({length:66},(_,i)=>({x:Math.cos(i*Math.PI/33),y:Math.sin(i*Math.PI/33)})),
  ];
  for(const shape of bad) assert.throws(()=>vectorBoolean('union',valid,shape));
});

test('256 reproducible rectangle pairs match analytical overlap and fill areas',()=>{
  let state=43;
  const next=()=>((state=Math.imul(state,1664525)+1013904223>>>0)%40);
  for(let i=0;i<256;i++){
    const x=next()-20,y=next()-20,w=next()+1,h=next()+1;
    const x2=next()-20,y2=next()-20,w2=next()+1,h2=next()+1;
    const intersection=Math.max(0,Math.min(x+w,x2+w2)-Math.max(x,x2))*Math.max(0,Math.min(y+h,y2+h2)-Math.max(y,y2));
    const a=box(x,y,w,h),b=box(x2,y2,w2,h2);
    assert.equal(sum(vectorBoolean('intersect',a,b)),intersection);
    assert.equal(sum(vectorBoolean('union',a,b)),w*h+w2*h2-intersection);
    assert.equal(sum(vectorBoolean('subtract',a,b)),w*h-intersection);
  }
});

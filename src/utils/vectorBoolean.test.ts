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

const lShape=[{x:0,y:0},{x:10,y:0},{x:10,y:4},{x:4,y:4},{x:4,y:10},{x:0,y:10}];
test('concave L vs rectangle has correct intersection area and subtract leaves a real hole',()=>{
  assert.equal(sum(vectorBoolean('intersect',lShape,box(2,2,6,6))),20);
  assert.equal(sum(vectorBoolean('subtract',lShape,box(2,2,6,6))),44);
  assert.equal(sum(vectorBoolean('union',lShape,box(2,2,6,6))),80);
  assert.equal(sum(vectorBoolean('subtract',lShape,box(1,1,2,2))),60);
});
function isInside(p:VectorPolygon, x:number, y:number):boolean {
  let inside = false;
  for (let i=0,j=p.length-1;i<p.length;j=i++) {
    const a=p[i],b=p[j];
    if ((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x) inside=!inside;
  }
  return inside;
}
test('two concave shapes produce deterministic searchable compound fills with no interior overlap',()=>{
  const u=[{x:1,y:1},{x:9,y:1},{x:9,y:10},{x:7,y:10},{x:7,y:3},{x:3,y:3},{x:3,y:10},{x:1,y:10}];
  for (const op of ['union','intersect','subtract'] as const) {
    const out=vectorBoolean(op,lShape,u);
    assert.deepEqual(out,vectorBoolean(op,lShape,u));
    assert.ok(vectorBooleanFillPath(out).endsWith(' Z'));
    for(let i=0;i<53;i++) for(let j=0;j<51;j++){
      const x=-0.7+i*0.2297,y=-0.81+j*0.2391;
      const a=isInside(lShape,x,y),b=isInside(u,x,y);
      const expected=op==='union'?a||b:op==='intersect'?a&&b:a&&!b;
      assert.equal(out.filter(p=>isInside(p,x,y)).length,Number(expected),`${op}: ${x},${y}`);
    }
  }
});
test('accepts redundant straight-through points but rejects overlapping/backtracking/self-touching outlines',()=>{
  const collinear=[{x:0,y:0},{x:3,y:0},...lShape.slice(1)];
  assert.deepEqual(vectorBoolean('intersect',collinear,box(2,2,6,6)),vectorBoolean('intersect',lShape,box(2,2,6,6)));
  const bad: VectorPolygon[]=[
    [{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:5,y:0},{x:0,y:10}],
    [{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:5,y:10},{x:5,y:0},{x:2,y:0},{x:2,y:10},{x:0,y:10}],
    [{x:0,y:0},{x:8,y:0},{x:5,y:0},{x:10,y:4},{x:0,y:10}],
  ];
  for (const p of bad) assert.throws(()=>vectorBoolean('union',p,lShape));
});
test('concave notches and disjoint bounding-box-overlap polygons do not change an untouched subtraction',()=>{
  const inNotch=box(6,6,2,2);
  assert.deepEqual(vectorBoolean('intersect',lShape,inNotch),[]);
  assert.deepEqual(vectorBoolean('subtract',lShape,inNotch),[lShape]);
  assert.deepEqual(vectorBoolean('union',lShape,inNotch),[lShape,inNotch]);
  assert.deepEqual(vectorBoolean('subtract',lShape,[...lShape].reverse()),[]);
  assert.equal(sum(vectorBoolean('intersect',lShape,[...lShape].reverse())),64);
});

test('deterministic radial simple polygons agree with independent point-in-polygon checks',()=>{
  let seed=139;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/0x100000000);
  const radial=(n:number,x:number,y:number)=>Array.from({length:n},(_,i)=>{
    const angle=i*2*Math.PI/n;
    const r=(i%2 ? 2 : 5)+random()*1.5;
    return {x:x+r*Math.cos(angle),y:y+r*Math.sin(angle)};
  });
  for(let run=0;run<12;run++) {
    const a=radial(8+run%5,0,0), b=radial(7+run%6,1.7,-1.2);
    const both=vectorBoolean('intersect',a,b), joined=vectorBoolean('union',a,b), diff=vectorBoolean('subtract',a,b);
    assert.ok(Math.abs(sum(joined)-(area(a)+area(b)-sum(both)))<1e-6);
    assert.ok(Math.abs(sum(diff)-(area(a)-sum(both)))<1e-6);
    for(let k=0;k<100;k++){
      const x=(random()-.5)*16,y=(random()-.5)*16;
      const i=isInside(a,x,y), j=isInside(b,x,y);
      assert.equal(both.filter(p=>isInside(p,x,y)).length, Number(i&&j));
      assert.equal(joined.filter(p=>isInside(p,x,y)).length, Number(i||j));
      assert.equal(diff.filter(p=>isInside(p,x,y)).length, Number(i&&!j));
    }
  }
});

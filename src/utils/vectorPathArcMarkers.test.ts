import test from 'node:test';
import assert from 'node:assert/strict';
import {vectorPathArcMarkers as sample} from './vectorPathArcMarkers';
import type {VectorNode} from './vectorForge';

const near=(a:number,b:number,e=1e-7)=>assert.ok(Math.abs(a-b)<=e,`${a} not within ${e} of ${b}`);
const pt=(x:number,y:number):VectorNode=>({x,y});
test('unequal line segments place markers at regular distances rather than segment or anchor indices',()=>{
  const path={closed:false,nodes:[pt(0,0),pt(90,0),pt(90,30)]};
  const result=sample(path,{count:5,tolerance:.001});
  near(result.estimatedTotalLength,120);
  assert.deepEqual(result.markers.map(p=>[p.x,p.y,p.angleDegrees]),[[0,0,0],[30,0,0],[60,0,0],[90,0,90],[90,30,90]]);
  const one=sample(path,{count:1,tolerance:.001}).markers[0];
  near(one.x,60);
  const inner=sample(path,{count:3,includeEndpoints:false,tolerance:.001}).markers;
  assert.deepEqual(inner.map(p=>p.fraction),[.25,.5,.75]);
});
test('inverts actual distance on a cubic with nonlinear parameter despite zero length gap',()=>{
  const path={closed:false,nodes:[{x:0,y:20,out:[0,20] as [number,number]},{x:100,y:20,in:[0,20] as [number,number]}]};
  const markers=sample(path,{count:5,tolerance:.002}).markers;
  markers.forEach((m,i)=>{
    near(m.x,25*i,m.distanceErrorBound+1e-7);
    near(m.y,20);
    near(m.angleDegrees,0);
  });
  near(markers[2].t,Math.cbrt(.5),.00002);
});
function arcLength(a:VectorNode,b:VectorNode,end:number){
  const p=a.out??[a.x,a.y],q=b.in??[b.x,b.y];
  function speed(t:number){
    const u=1-t;
    return 3*Math.hypot(u*u*(p[0]-a.x)+2*t*u*(q[0]-p[0])+t*t*(b.x-q[0]),
      u*u*(p[1]-a.y)+2*t*u*(q[1]-p[1])+t*t*(b.y-q[1]));
  }
  const steps=8192,h=end/steps;
  let sum=speed(0)+speed(end);
  for(let i=1;i<steps;i++)sum+=(i%2?4:2)*speed(i*h);
  return sum*h/3;
}
test('numerical oracle verifies advertised bounds on strongly curved multi-segment path',()=>{
  const a:VectorNode={x:140,y:160,out:[900,-160]},b:VectorNode={x:740,y:480,in:[-50,900],out:[800,680]},c:VectorNode={x:600,y:900,in:[500,740]};
  const path={closed:false,nodes:[a,b,c]};
  const tolerance=.002,result=sample(path,{count:31,tolerance});
  const l1=arcLength(a,b,1), l2=arcLength(b,c,1),total=l1+l2;
  near(result.estimatedTotalLength,total,result.lengthErrorBound+1e-7);
  result.markers.forEach(m=>{
    const actual=m.segmentIndex===0?arcLength(a,b,m.t):l1+arcLength(b,c,m.t);
    near(actual,total*m.fraction,m.distanceErrorBound+1e-7);
    assert.ok(m.distanceErrorBound<=tolerance);
  });
});
test('closed markers omit duplicated origin, preserve orientation and never mutate source',()=>{
  const path={closed:true,nodes:[pt(10,10),pt(40,10),pt(40,40),pt(10,40)]};
  const snapshot=JSON.stringify(path);
  const result=sample(path,{count:4,tolerance:.002});
  assert.deepEqual(result.markers.map(p=>[p.x,p.y,p.angleDegrees]),[[10,10,0],[40,10,90],[40,40,180],[10,40,270]]);
  near(result.estimatedTotalLength,120);
  assert.equal(JSON.stringify(path),snapshot);
});
test('skips null spans, supplies one-sided stationary endpoint tangents, rejects invalid or lengthless path',()=>{
  const path={closed:false,nodes:[pt(20,50),{...pt(20,50),out:[20,50] as [number,number]},
    {...pt(80,50),in:[80,50] as [number,number]},pt(80,50)]};
  const r=sample(path,{count:2});
  assert.deepEqual(r.markers.map(m=>[m.segmentIndex,m.angleDegrees]),[[1,0],[1,0]]);
  assert.throws(()=>sample({closed:false,nodes:[pt(20,50),pt(20,50)]},{count:2}),/no measurable/);
  assert.throws(()=>sample(path,{count:101}),/1–100/);
  assert.throws(()=>sample(path,{count:2,tolerance:0}),/tolerance/);
});
test('can target one actual compound ring without traversing an imaginary seam between rings',()=>{
  const path={closed:true,nodes:[pt(10,10),pt(100,10),pt(100,100),pt(10,100)],
    contours:[[pt(20,20),pt(40,20),pt(40,40),pt(20,40)]]};
  const selected=sample(path,{count:4,contourIndex:1});
  assert.equal(selected.contourIndex,1);
  near(selected.estimatedTotalLength,80);
  assert.deepEqual(selected.markers.map(p=>[p.x,p.y]),[[20,20],[40,20],[40,40],[20,40]]);
  near(sample(path,{count:4}).estimatedTotalLength,360);
  assert.throws(()=>sample(path,{count:4,contourIndex:2}),/vector contour/);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {splitVectorPathAtArc as split} from './vectorArcPathSplit';
import {vectorPathArcPositions} from './vectorPathArcMarkers';
import type {VectorNode,VectorPath} from './vectorForge';
const pt=(x:number,y:number):VectorNode=>({x,y});
const path:VectorPath={name:'Stroke',closed:false,nodes:[pt(0,10),pt(90,10),pt(90,40)],fill:'none',stroke:'#552211',width:5,strokeStyle:{join:'bevel',cap:'square'}};
const near=(a:number,b:number,e=1e-7)=>assert.ok(Math.abs(a-b)<=e,`${a} not within ${e} of ${b}`);
function pointAt(a:VectorNode,b:VectorNode,t:number){
  const u=1-t,p=a.out??[a.x,a.y],q=b.in??[b.x,b.y];
  return [u**3*a.x+3*u*u*t*p[0]+3*u*t*t*q[0]+t**3*b.x,u**3*a.y+3*u*u*t*p[1]+3*u*t*t*q[1]+t**3*b.y];
}
test('splits by distance across unequal straight segments and creates two editable open paths',()=>{
  const result=split(path,{fraction:.8,tolerance:.001});
  assert.equal(result.location.segmentIndex,1);
  assert.ok(!result.reusedAnchor);
  assert.deepEqual(result.pieces.map(p=>p.nodes),[[pt(0,10),pt(90,10),pt(90,16)],[pt(90,16),pt(90,40)]]);
  assert.deepEqual(result.pieces.map(p=>p.closed),[false,false]);
  assert.notStrictEqual(result.pieces[0].strokeStyle,result.pieces[1].strokeStyle);
  assert.deepEqual(result.pieces[1].strokeStyle,path.strokeStyle);
});
test('does not introduce duplicate anchors when fraction lands on an existing join',()=>{
  const {pieces,reusedAnchor}=split(path,{fraction:.75,tolerance:.001});
  assert.ok(reusedAnchor);
  assert.deepEqual(pieces.map(p=>p.nodes),[[pt(0,10),pt(90,10)],[pt(90,10),pt(90,40)]]);
});
test('nonlinear collinear cubic locates fraction by length instead of treating it as parameter',()=>{
  const clamped={...path,nodes:[{x:0,y:20,out:[0,20] as [number,number]},{x:100,y:20,in:[0,20] as [number,number]}]};
  const {pieces,location}=split(clamped,{fraction:.2,tolerance:.001});
  near(location.t,Math.cbrt(.2),.00001);
  near(pieces[0].nodes[1].x,20,location.distanceErrorBound+1e-7);
});
test('split reparameterizes the actual geometry and leaves neighboring control values untouched',()=>{
  const curved:VectorPath={...path,nodes:[{x:100,y:120,out:[200,10]},
    {x:480,y:420,in:[250,700],out:[550,500]},{x:800,y:600,in:[650,400]}]};
  const snapshot=JSON.stringify(curved);
  const {pieces,location}=split(curved,{fraction:.24,tolerance:.006});
  assert.equal(location.segmentIndex,0);
  const [a,b]=curved.nodes;
  for(let i=0;i<=64;i++){
    const t=i/64,s=location.t;
    const pairs=[
      [pointAt(a,b,s*t),pointAt(pieces[0].nodes[0],pieces[0].nodes[1],t)],
      [pointAt(a,b,s+(1-s)*t),pointAt(pieces[1].nodes[0],pieces[1].nodes[1],t)],
    ];
    pairs.forEach(([expected,actual])=>actual.forEach((coordinate,j)=>near(coordinate,expected[j])));
  }
  assert.deepEqual(pieces[1].nodes[1].out,b.out);
  assert.deepEqual(pieces[1].nodes[2],curved.nodes[2]);
  assert.equal(JSON.stringify(curved),snapshot);
});
test('handles a maximum-node source when both resulting editable pieces fit',()=>{
  const n=48,saturated={...path,nodes:Array.from({length:n},(_,i)=>pt(i*20,50))};
  const result=split(saturated,{fraction:.5,tolerance:.001});
  assert.equal(result.pieces[0].nodes.length,25);
  assert.equal(result.pieces[1].nodes.length,25);
});
test('rejects unsupported paint/topology or out-of-artboard arc points before changing any nodes',()=>{
  assert.throws(()=>split(path,{fraction:1}),/inside/);
  assert.throws(()=>split({...path,closed:true},{fraction:.4}),/open contour/);
  assert.throws(()=>split({...path,strokeStyle:{dash:[3,8]}},{fraction:.4}),/dashes/);
  const out:VectorPath={...path,nodes:[{x:20,y:50,out:[30,-900]},{x:80,y:50,in:[70,-900]}]};
  assert.throws(()=>split(out,{fraction:.5}),/editable artboard/);
});
test('shared arc position entry point preserves arbitrary fractions and caller order',()=>{
  const markers=vectorPathArcPositions(path,{fractions:[.8,0,.25,1],tolerance:.001}).markers;
  assert.deepEqual(markers.map(m=>m.fraction),[.8,0,.25,1]);
  assert.deepEqual(markers.map(m=>[m.x,m.y]),[[90,16],[0,10],[30,10],[90,40]]);
  assert.throws(()=>vectorPathArcPositions(path,{fractions:[-.1]}),/fractions/);
});

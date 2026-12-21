import test from 'node:test';
import assert from 'node:assert/strict';
import {trimVectorPath as trim} from './vectorPathTrim';
import type {VectorNode,VectorPath} from './vectorForge';

const pt=(x:number,y:number):VectorNode=>({x,y});
const line:VectorPath={name:'Trim stroke',closed:false,fill:'none',stroke:'#123465',width:4,strokeStyle:{cap:'round'},nodes:[pt(0,10),pt(90,10),pt(90,40)]};
const near=(a:number,b:number,e=1e-7)=>assert.ok(Math.abs(a-b)<=e,`${a} not within ${e} of ${b}`);
function pointAt(a:VectorNode,b:VectorNode,t:number){
  const u=1-t,p=a.out??[a.x,a.y],q=b.in??[b.x,b.y];
  return [u**3*a.x+3*u*u*t*p[0]+3*u*t*t*q[0]+t**3*b.x,u**3*a.y+3*u*u*t*p[1]+3*u*t*t*q[1]+t**3*b.y];
}
test('trim removes outside geometry by distance along unequal straight edges and preserves the interior anchor',()=>{
  const r=trim(line,{startPercent:25,endPercent:87.5});
  assert.ok(r.changed);
  assert.deepEqual(r.path.nodes,[pt(30,10),pt(90,10),pt(90,25)]);
  assert.equal(r.path.stroke,line.stroke);
  assert.equal(r.path.width,line.width);
  assert.deepEqual(r.path.strokeStyle,line.strokeStyle);
  assert.ok(r.retainedLengthLowerBound>74.99999);
});
test('a trim ending exactly at an existing anchor creates no duplicate or empty segment',()=>{
  const r=trim(line,{startPercent:25,endPercent:75});
  assert.deepEqual(r.path.nodes,[pt(30,10),pt(90,10)]);
  const s=trim(line,{startPercent:75,endPercent:100});
  assert.deepEqual(s.path.nodes,[pt(90,10),pt(90,40)]);
});
test('two cuts on one nonlinear cubic use actual distance and preserve the in-between curve exactly',()=>{
  const nonlinear:VectorPath={...line,nodes:[{x:0,y:40,out:[0,40]},{x:100,y:40,in:[0,40]}]};
  const r=trim(nonlinear,{startPercent:20,endPercent:80,tolerance:.001});
  assert.ok(r.changed);
  const [a,b]=r.path.nodes;
  near(a.x,20,r.start.distanceErrorBound+1e-7);
  near(b.x,80,r.end.distanceErrorBound+1e-7);
  assert.equal(r.path.nodes.length,2);
  for(let i=0;i<=50;i++){
    const t=i/50,actual=pointAt(a,b,t);
    const expected=pointAt(nonlinear.nodes[0],nonlinear.nodes[1],r.start.t+t*(r.end.t-r.start.t));
    actual.forEach((p,j)=>near(p,expected[j]));
  }
});
test('curved partial edges and full interior spans retain original curve controls and winding order',()=>{
  const path:VectorPath={...line,nodes:[
    {x:80,y:160,out:[140,30]},{x:340,y:500,in:[290,420],out:[400,550]},
    {x:620,y:300,in:[550,330],out:[690,220]},{x:900,y:600,in:[850,550]},
  ]};
  const original=JSON.stringify(path);
  const r=trim(path,{startPercent:13,endPercent:86,tolerance:.004});
  assert.ok(r.changed);
  assert.deepEqual([r.start.segmentIndex,r.end.segmentIndex],[0,2]);
  assert.deepEqual(r.path.nodes.slice(1,-1).map(n=>[n.x,n.y]),[[340,500],[620,300]]);
  assert.deepEqual(r.path.nodes[1].out,path.nodes[1].out);
  assert.deepEqual(r.path.nodes[2].in,path.nodes[2].in);
  for(let i=0;i<=40;i++){
    const u=i/40;
    const edges=[
      [pointAt(r.path.nodes[0],r.path.nodes[1],u),pointAt(path.nodes[0],path.nodes[1],r.start.t+(1-r.start.t)*u)],
      [pointAt(r.path.nodes[2],r.path.nodes[3],u),pointAt(path.nodes[2],path.nodes[3],r.end.t*u)],
    ];
    for(const [actual,expected] of edges)actual.forEach((p,j)=>near(p,expected[j]));
  }
  assert.deepEqual(trim(path,{startPercent:13,endPercent:86,tolerance:.004}),r); // same preview/commit data
  assert.equal(JSON.stringify(path),original);
});
test('supports a stroke-only closed contour as an open arc, no silent removal of fill, compound, or dash',()=>{
  const box={...line,closed:true,nodes:[pt(10,10),pt(40,10),pt(40,40),pt(10,40)]};
  const result=trim(box,{startPercent:12.5,endPercent:100});
  assert.equal(result.path.closed,false);
  assert.deepEqual(result.path.nodes,[pt(25,10),pt(40,10),pt(40,40),pt(10,40),pt(10,10)]);
  assert.throws(()=>trim({...box,fill:'#182345'},{startPercent:10,endPercent:50}),/filled closed path/);
  assert.throws(()=>trim({...box,contours:[[pt(15,15),pt(20,15),pt(20,20)]],fillRule:'evenodd'},{startPercent:10,endPercent:50}),/compound/);
  assert.throws(()=>trim({...line,strokeStyle:{dash:[3,2]}},{startPercent:10,endPercent:50}),/Remove dashes/);
});
test('whole range is a true no-op; reversed, near-zero and out-of-artboard ranges fail cleanly',()=>{
  assert.strictEqual(trim(line,{startPercent:0,endPercent:100}).path,line);
  assert.equal(trim(line,{startPercent:0,endPercent:100}).changed,false);
  assert.throws(()=>trim(line,{startPercent:90,endPercent:5}),/increasing/);
  assert.throws(()=>trim(line,{startPercent:1,endPercent:1+1e-12}),/too short/);
  const out:VectorPath={...line,nodes:[{x:20,y:50,out:[30,-900]},{x:80,y:50,in:[70,-900]}]};
  assert.throws(()=>trim(out,{startPercent:45,endPercent:95}),/editable artboard/);
});

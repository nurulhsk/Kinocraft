import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectVectorBezierBlade as inspect,splitOpenVectorBezierWithBlade as split,type VectorBezierBlade} from './vectorBezierBlade';
import type {VectorGraphic,VectorNode,VectorPath} from './vectorForge';

const base:VectorPath={name:'Cubic',closed:false,fill:'none',stroke:'#224455',width:3,nodes:[]};
const cubic=(y:[number,number,number,number]):VectorPath=>({...base,nodes:[{x:100,y:y[0],out:[300,y[1]]},{x:700,y:y[3],in:[500,y[2]]}]});
const line:VectorBezierBlade=[[150,500],[650,500]];
const near=(a:number,b:number,e=1e-7)=>assert.ok(Math.abs(a-b)<=e,`${a} ≠ ${b}`);
const evalCurve=(a:VectorNode,b:VectorNode,t:number)=>{
  const p=a.out??[a.x,a.y],q=b.in??[b.x,b.y],u=1-t;
  return [u**3*a.x+3*u*u*t*p[0]+3*u*t*t*q[0]+t**3*b.x,u**3*a.y+3*u*u*t*p[1]+3*u*t*t*q[1]+t**3*b.y];
};
test('cubic with three analytic roots yields four editable curves, exactly reparameterizing the original',()=>{
  const p=cubic([420,640,360,580]), doc={title:'Three roots',paths:[p]};
  const r=split(doc,0,line);
  assert.deepEqual(r.pieceIndices,[0,1,2,3]);
  const roots=[.2,.5,.8];
  r.hits.forEach((hit,i)=>{assert.equal(hit.kind,'crossing');near(hit.t,roots[i]);near(hit.x,100+600*roots[i]);near(hit.y,500);assert.ok(hit.residual<1e-7);});
  const ends=[0,...r.hits.map(v=>v.t),1];
  r.graphic.paths.forEach((seg,i)=>{
    assert.ok(seg.nodes[0].out&&seg.nodes[1].in);
    for(let k=0;k<=50;k++){
      const t=k/50,a=evalCurve(...[p.nodes[0],p.nodes[1],ends[i]+t*(ends[i+1]-ends[i])] as const),b=evalCurve(seg.nodes[0],seg.nodes[1],t);
      near(a[0],b[0]);near(a[1],b[1]);
    }
  });
});
test('finite blade only cuts the intersection it actually reaches; direction reversal is invariant',()=>{
  const p=cubic([420,640,360,580]),doc={title:'Finite',paths:[p]};
  const r=split(doc,0,[[300,500],[510,500]]);
  assert.equal(r.hits.length,1);near(r.hits[0].t,.5);assert.equal(r.pieceIndices.length,2);
  const reversed=inspect(p,[...line].reverse() as unknown as VectorBezierBlade);
  assert.deepEqual(reversed.map(h=>h.t),inspect(p,line).map(h=>h.t));
  const none=split(doc,0,[[5,500],[80,500]]);
  assert.strictEqual(none.graphic,doc);
});
test('isolated quadratic contact is a touch, but stationary cubic inflection still crosses',()=>{
  const touch=cubic([600,466.6666666666667,466.6666666666667,600]);
  const result=split({title:'Tangency',paths:[touch]},0,line);
  assert.deepEqual(result.pieceIndices,[]);
  assert.equal(result.hits[0].kind,'touch');near(result.hits[0].t,.5);
  const flat=cubic([375,625,375,625]);
  const r=split({title:'Stationary crossing',paths:[flat]},0,line);
  assert.deepEqual(r.pieceIndices,[0,1]);assert.equal(r.hits[0].kind,'crossing');near(r.hits[0].t,.5);
});
test('an existing anchor crossing is counted once; corners touching and terminal contacts remain uncut',()=>{
  const l:VectorBezierBlade=[[100,500],[800,500]];
  const p={...base,nodes:[{x:150,y:600},{x:300,y:500},{x:420,y:400},{x:520,y:500},{x:650,y:390},{x:750,y:500}]};
  const r=split({title:'Anchor',paths:[p]},0,l);
  assert.deepEqual(r.hits.map(h=>[h.segmentIndex,h.t,h.kind]),[[1,0,'crossing'],[3,0,'touch'],[4,1,'touch']]);
  assert.deepEqual(r.graphic.paths.map(q=>q.nodes),[p.nodes.slice(0,2),p.nodes.slice(1)]);
});
test('coincident spans fail closed; rejects dashed/closed/linked input and preserves an unrelated native clip',()=>{
  const p=cubic([420,640,360,580]);
  const overlap={...base,nodes:[{x:200,y:500},{x:700,y:500}]};
  assert.throws(()=>inspect(overlap,line),/overlaps/);
  assert.throws(()=>inspect({...p,closed:true,nodes:[...p.nodes,{x:740,y:900}]},line),/open path/);
  assert.throws(()=>split({title:'Dashed',paths:[{...p,strokeStyle:{dash:[6,4]}}]},0,line),/dash/);
  const mask:VectorPath={...base,name:'Mask',closed:true,stroke:'none',width:0,nodes:[{x:300,y:300},{x:550,y:300},{x:550,y:700}]};
  const target={...p,name:'Target'};
  const doc:VectorGraphic={title:'Keep mask',paths:[p,target,mask],clips:[{source:2,target:1,rule:'evenodd'}]};
  assert.throws(()=>split(doc,1,line),/linked/);
  const r=split(doc,0,line);
  assert.deepEqual(r.graphic.clips,[{source:5,target:4,rule:'evenodd'}]);
  assert.strictEqual(r.graphic.paths[4],target);assert.strictEqual(r.graphic.paths[5],mask);
});
test('the same analytic roots are recovered on an oblique blade after an affine change of coordinates',()=>{
  const transform=(p:readonly [number,number]):[number,number]=>[100+.7*p[0],120+.25*p[0]+.6*p[1]];
  const source=cubic([420,640,360,580]);
  const transformed={...source,nodes:source.nodes.map(n=>{
    const [x,y]=transform([n.x,n.y]);
    return {x,y,in:n.in&&transform(n.in),out:n.out&&transform(n.out)};
  })};
  const blade:VectorBezierBlade=[transform(line[0]),transform(line[1])];
  const hits=inspect(transformed,blade);
  assert.equal(hits.length,3);
  hits.forEach((hit,i)=>{
    const t=[.2,.5,.8][i],expected=transform([100+600*t,500]);
    near(hit.t,t);near(hit.x,expected[0]);near(hit.y,expected[1]);
  });
});
test('a near-but-unresolved extrema contact is refused rather than rounded into a tangent',()=>{
  const values:[number,number,number,number]=[600+5e-11,466.6666666666667+5e-11,466.6666666666667+5e-11,600+5e-11];
  assert.throws(()=>inspect(cubic(values),line),/ambiguous tangency/);
});

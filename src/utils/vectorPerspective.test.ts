import assert from 'node:assert/strict';
import test from 'node:test';
import {DEFAULT_VECTOR_PATTERN} from './vectorPattern';
import {vectorPerspectiveSourceQuad as sourceQuad,warpVectorPerspective as warp,type PerspectiveQuad} from './vectorPerspective';
import type {VectorGraphic,VectorPath} from './vectorForge';

const box=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const card:VectorPath={name:'Card',closed:true,nodes:box(100,100,200,200),contours:[box(180,180,40,40)],fillRule:'evenodd',fill:'#446677',stroke:'none',width:0};
const interior={...card,name:'Interior',contours:undefined,nodes:[{x:200,y:200},{x:230,y:200},{x:212,y:230}],fill:'#aa4411'};
const clipped={...card,name:'Clipped paint',contours:undefined,nodes:box(650,400,180,140)};
const mask={...card,name:'Mask',fill:'none',contours:undefined,nodes:box(670,420,110,110)};
const doc:VectorGraphic={title:'Projective art',paths:[card,interior,clipped,mask],clips:[{target:2,source:3,rule:'evenodd'}]};
const trapezoid:PerspectiveQuad=[[100,100],[500,100],[400,500],[200,500]];
const near=(a:number,b:number,t=1e-8)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
test('maps corners exactly and gives the correct non-affine center rather than a bilinear or affine approximation',()=>{
  assert.deepEqual(sourceQuad(doc,[0,1]),[[100,100],[300,100],[300,300],[100,300]]);
  const result=warp(doc,[0,1],trapezoid);
  assert.ok(result.changed);
  result.graphic.paths[0].nodes.forEach((n,i)=>{near(n.x,trapezoid[i][0]);near(n.y,trapezoid[i][1]);});
  const center=result.graphic.paths[1].nodes[0];
  near(center.x,300);near(center.y,1100/3);
  assert.notEqual(center.y,300);
  const hole=result.graphic.paths[0].contours!;
  assert.equal(hole.length,1);
  assert.equal(hole[0].length,4);
  assert.equal(result.graphic.paths[0].fillRule,'evenodd');
  assert.notDeepEqual(hole,card.contours);
  assert.deepEqual(result.graphic.clips,doc.clips);
  assert.equal(result.graphic.paths[2],clipped);
  assert.equal(result.graphic.paths[3],mask);
});
test('identity creates no undo candidate; affine rectangle remains exact',()=>{
  const rect=sourceQuad(doc,[0]);
  const identity=warp(doc,[0],rect);
  assert.equal(identity.changed,false);assert.strictEqual(identity.graphic,doc);
  const moved=warp(doc,[0],[[150,180],[350,180],[350,380],[150,380]]);
  assert.deepEqual(moved.graphic.paths[0].nodes,box(150,180,200,200));
});
test('refuses folded, degenerate, off-artboard and extreme frames atomically',()=>{
  const snapshot=JSON.stringify(doc);
  const bad:PerspectiveQuad[]=[
    [[100,100],[500,100],[200,500],[400,500]],
    [[100,100],[500,100],[500,100],[100,400]],
    [[-2,100],[500,100],[400,500],[200,500]],
    [[100,100],[600,100],[600,103],[100,100.01]],
  ];
  for(const frame of bad)assert.throws(()=>warp(doc,[0],frame));
  assert.equal(JSON.stringify(doc),snapshot);
});
test('refuses linked operands, cubic geometry, live strokes and gradient paint; retains solid multi-paint treatment',()=>{
  for(const i of [2,3])assert.throws(()=>warp(doc,[0,i],trapezoid),/Linked clip/);
  const cubic={...card,nodes:[{x:100,y:100,out:[120,130] as [number,number]},...card.nodes.slice(1)]};
  const liveStroke={...card,stroke:'#332211',width:3};
  const gradient={...card,gradient:{from:'#112233',to:'#334455',angle:45}};
  for(const [p,reason] of [[cubic,/Bézier/],[liveStroke,/stroke/],[gradient,/solid fills/]] as const){
    assert.throws(()=>warp({...doc,paths:[p,...doc.paths.slice(1)]},[0],trapezoid),reason);
  }
  assert.throws(()=>warp(doc,[0,0],trapezoid),/different/);
  const stack:VectorPath={...card,fill:'none',paintStack:[{kind:'fill',color:'#334455',opacity:.5}]};
  const result=warp({...doc,paths:[stack,...doc.paths.slice(1)]},[0],trapezoid).graphic.paths[0];
  assert.deepEqual(result.paintStack,stack.paintStack);

});

test('rejects live effects, rounding, patterned, locked and hidden operands',()=>{
 for(const option of [{locked:true},{hidden:true},{cornerRadius:12},{shadow:{color:'#000000',offsetX:4,offsetY:5,blur:6,opacity:.4}},
  {paintStack:[{kind:'pattern' as const,pattern:DEFAULT_VECTOR_PATTERN}]}]){
  assert.throws(()=>warp({...doc,paths:[{...card,...option},...doc.paths.slice(1)]},[0],trapezoid),/Unlock|rounding and effects|gradients or patterns/);
 }
});

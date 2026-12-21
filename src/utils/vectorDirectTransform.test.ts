import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {VectorPath} from './vectorForge';
import {previewVectorDirectTransform,vectorDirectCurveBounds,vectorDirectPivot,vectorDirectTransform} from './vectorDirectTransform';
const open:VectorPath={name:'Arch',closed:false,fill:'none',stroke:'#aabbcc',width:8,nodes:[
  {x:200,y:300,in:[100,50],out:[200,500]},{x:400,y:300,in:[400,500],out:[2000,2000]},
]};
test('pivot uses tight cubic bounds, ignores stroke and unused endpoint controls',()=>{
  const bounds=vectorDirectCurveBounds(open)!;
  assert.deepEqual(bounds,{left:200,right:400,top:300,bottom:450});
  assert.deepEqual(vectorDirectPivot(bounds),[300,375]);
});
test('closing cubic participates in bounds for closed paths',()=>{
  const path={...open,closed:true,nodes:[
    {x:0,y:100,in:[0,0] as [number,number]},{x:10,y:110},{x:20,y:100,out:[20,0] as [number,number]},
  ]};
  assert.deepEqual(vectorDirectCurveBounds(path),{left:0,right:20,top:25,bottom:110});
});
test('continuous rotation crosses angular wrap cleanly; Shift snaps in 15° increments',()=>{
  const angle=179*Math.PI/180,d=-175*Math.PI/180;
  const actual=vectorDirectTransform('rotate',[0,0],[Math.cos(angle),Math.sin(angle)],[Math.cos(d),Math.sin(d)],false);
  assert.ok(actual?.kind==='rotate'&&Math.abs(actual.degrees-6)<1e-9);
  assert.deepEqual(vectorDirectTransform('rotate',[0,0],[1,0],[1,.4],true),{kind:'rotate',degrees:15,pivot:[0,0]});
});
test('scaling preserves opposite directions and offers Shift aspect constraint',()=>{
  assert.deepEqual(vectorDirectTransform('scale',[100,100],[110,120],[120,130],false),{kind:'scale',x:2,y:1.5,pivot:[100,100]});
  assert.deepEqual(vectorDirectTransform('scale',[100,100],[110,120],[120,130],true),{kind:'scale',x:1.6,y:1.6,pivot:[100,100]});
  assert.equal(vectorDirectTransform('scale',[100,100],[110,120],[90,130],false),undefined);
});
test('preview uses existing validated transform; accepted nodes and controls are exact, outputs never mutate originals',()=>{
  const small={...open,nodes:[{x:200,y:300,out:[200,350] as [number,number]},{x:400,y:300,in:[400,350] as [number,number]}]};
  const result=previewVectorDirectTransform(small,{kind:'scale',x:2,y:1,pivot:[300,325]});
  assert.equal(result.changed,true);
  assert.deepEqual(result.path.nodes[0],{x:100,y:300,out:[100,350]});
  assert.deepEqual(small.nodes[0],{x:200,y:300,out:[200,350]});
  const rejected=previewVectorDirectTransform(open,{kind:'scale',x:2,y:2,pivot:[300,375]});
  assert.equal(rejected.changed,false);
  assert.match(rejected.error!,/handle/);
  assert.strictEqual(rejected.path,open);
});
test('compound pivot includes every ring and existing validated transform moves controls without losing paint',()=>{
  const compound:VectorPath={...open,closed:true,fillRule:'evenodd',fill:'#778899',
    nodes:[{x:100,y:100},{x:300,y:100},{x:300,y:300},{x:100,y:300}],
    contours:[[{x:260,y:220},{x:330,y:220,out:[380,220]},{x:330,y:250},{x:260,y:250}]],
  };
  const bounds=vectorDirectCurveBounds(compound)!;
  assert.ok(bounds.right>330&&bounds.right<380);
  const pivot=vectorDirectPivot(bounds);
  const result=previewVectorDirectTransform(compound,{kind:'rotate',degrees:90,pivot});
  assert.ok(result.changed);
  const handle=result.path.contours?.[0][1].out!;
  assert.ok(Math.abs(handle[0]-(pivot[0]+pivot[1]-220))<1e-9);
  assert.ok(Math.abs(handle[1]-(pivot[1]+380-pivot[0]))<1e-9);
  assert.equal(result.path.fillRule,'evenodd');
  assert.equal(result.path.fill,'#778899');
  assert.deepEqual(compound.contours?.[0][1].out,[380,220]);
});

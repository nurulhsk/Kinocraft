import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {VectorPath} from './vectorForge';
import {applyVectorPointDraft,vectorPointDraft} from './vectorPointInspector';

const path:VectorPath={name:'Spline',closed:false,fill:'none',stroke:'#aabbcc',width:2,nodes:[
  {x:10,y:10,out:[12,13]},{x:50.125,y:60.0625,in:[38,44],out:[70,80]},{x:400,y:400,in:[388,390]},
]};
test('precise anchor translation shifts both attached control points without modifying untouched paths or nodes',()=>{
  const draft={...vectorPointDraft(path.nodes[1]),x:'50.25',y:'60.125'};
  const result=applyVectorPointDraft(path,1,draft);
  assert.ok(result.ok&&result.changed);
  assert.deepEqual(result.path.nodes[1],{x:50.25,y:60.125,in:[38.125,44.0625],out:[70.125,80.0625]});
  assert.strictEqual(result.path.nodes[0],path.nodes[0]);
  assert.deepEqual(path.nodes[1],{x:50.125,y:60.0625,in:[38,44],out:[70,80]});
});
test('paired signed offsets independently apply or remove existing handles',()=>{
  const draft={...vectorPointDraft(path.nodes[1]),inX:'',inY:'',outX:'-.25',outY:'3.125'};
  const result=applyVectorPointDraft(path,1,draft);
  assert.ok(result.ok&&result.changed);
  assert.deepEqual(result.path.nodes[1],{x:50.125,y:60.0625,out:[49.875,63.1875]});
});
test('partial, non-numeric, or out-of-range inputs reject the entire edit',()=>{
  const draft=vectorPointDraft(path.nodes[1]);
  assert.match((applyVectorPointDraft(path,1,{...draft,inX:''}) as {error:string}).error,/both/);
  assert.match((applyVectorPointDraft(path,1,{...draft,x:'0x20'}) as {error:string}).error,/Anchor/);
  assert.match((applyVectorPointDraft(path,1,{...draft,outX:'3000'}) as {error:string}).error,/editable range/);
  assert.match((applyVectorPointDraft(path,0,{...vectorPointDraft(path.nodes[0]),inX:'1',inY:'2'}) as {error:string}).error,/adjoining segment/);
});
test('unchanged high-precision values remain the exact same path and locked updates are rejected',()=>{
  const precise={...path,nodes:[path.nodes[0],{x:0.3,y:0.1,in:[0.1,0.3] as [number,number]},path.nodes[2]]};
  const draft=vectorPointDraft(precise.nodes[1]);
  assert.deepEqual(applyVectorPointDraft(precise,1,draft),{ok:true,changed:false,path:precise});
  assert.deepEqual(applyVectorPointDraft(precise,1,{...draft,x:'30'},true),{ok:false,error:'This path is locked.'});
});
test('active secondary contour edits only that ring of a compound path',()=>{
  const first=[...path.nodes],second=path.nodes.map(n=>({...n,x:n.x+20}));
  const compound={...path,closed:true,fillRule:'evenodd' as const,nodes:first,contours:[second]};
  const draft={...vectorPointDraft(second[1]),y:'72.125'};
  const result=applyVectorPointDraft(compound,1,draft,false,1);
  assert.ok(result.ok&&result.changed);
  assert.strictEqual(result.path.nodes,first);
  assert.strictEqual(result.path.contours![0][0],second[0]);
  assert.equal(result.path.contours![0][1].y,72.125);
  assert.equal(result.path.fillRule,'evenodd');
});

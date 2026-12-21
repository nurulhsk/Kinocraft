import assert from 'node:assert/strict';
import test from 'node:test';
import {DEFAULT_VECTOR_PATTERN} from './vectorPattern';
import {type VectorGraphic,type VectorPath,validateVectorGraphic} from './vectorForge';
import {shearVectorPath,vectorShearRestriction} from './vectorShear';
const solid:VectorPath={pathId:'p',name:'Face',closed:true,fill:'#123456',stroke:'none',width:0,fillRule:'evenodd',nodes:[{x:350,y:400,out:[300,450]},{x:650,y:400,in:[700,420]},{x:650,y:600},{x:350,y:600}],contours:[[{x:450,y:450},{x:550,y:500},{x:450,y:550}]]};
const mask:VectorPath={...solid,pathId:'m',fill:'none'};
const target:VectorPath={...solid,pathId:'t'};
const doc:VectorGraphic={title:'Edit',paths:[solid,mask,target],clips:[{source:1,target:2,rule:'evenodd'}],groups:[{id:'g',name:'Set',members:['p','t']}]};
const sx={axis:'x',degrees:45,pivot:500} as const;
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-9);
test('exact affine transform on cubic controls, anchors and compound hole, unchanged group and unrelated clips',()=>{
 const result=shearVectorPath(doc,0,sx);
 const p=result.paths[0];
 near(p.nodes[0].x,250); near(p.nodes[0].out![0],250); near(p.nodes[1].in![0],620); near(p.contours![0][0].x,400);
 assert.equal(p.fillRule,'evenodd'); assert.equal(p.pathId,'p'); assert.equal(result.paths[1],mask);
 assert.equal(result.groups,doc.groups); assert.equal(result.clips,doc.clips);
 assert.equal(solid.nodes[0].x,350); validateVectorGraphic(result);
});
test('reverse vertical affine shear recovers curves and retains fixed-axis points',()=>{
 const opts={axis:'y',degrees:30,pivot:350} as const;
 const a=shearVectorPath(doc,0,opts),b=shearVectorPath(a,0,{...opts,degrees:-30});
 assert.equal(a.paths[0].nodes[0].y,400);
 for(let i=0;i<solid.nodes.length;i++) near(b.paths[0].nodes[i].y,solid.nodes[i].y);
 assert.equal(shearVectorPath(doc,0,{...opts,degrees:0}),doc);
});
test('clip source/target, hidden and locked paths block, as do live stroke and rounding',()=>{
 for(const i of [1,2])assert.match(vectorShearRestriction(doc,i),/clip/);
 for(const flag of [{locked:true},{hidden:true},{stroke:'#777777',width:5},{cornerRadius:5},{paintStack:[{kind:'pattern' as const,pattern:DEFAULT_VECTOR_PATTERN}]}]){
  assert.throws(()=>shearVectorPath({...doc,paths:[{...solid,...flag}]},0,sx));
 }
});
test('does not clamp failing anchors or handles or accept out-of-range angle',()=>{
 assert.throws(()=>shearVectorPath(doc,0,{...sx,degrees:80}),/angle/);
 assert.throws(()=>shearVectorPath(doc,0,{...sx,degrees:75,pivot:0}),/anchor/);
 const far={...solid,nodes:[{...solid.nodes[0],out:[1990,700] as [number,number]},...solid.nodes.slice(1)]};
 assert.throws(()=>shearVectorPath({...doc,paths:[far]},0,sx),/handle/);
});

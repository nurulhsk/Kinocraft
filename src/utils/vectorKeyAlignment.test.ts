import {test} from 'node:test';
import assert from 'node:assert/strict';
import {layoutVectorPaths,vectorGeometryBounds} from './vectorLayout';
import type {VectorGraphic,VectorPath} from './vectorForge';
const box=(name:string,x:number,y:number,w:number,h:number):VectorPath=>({name,fill:'#345678',stroke:'none',width:0,closed:true,
 nodes:[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]});
const fixture=():VectorGraphic=>({title:'Key artwork',paths:[
 {...box('Reference',420,290,190,160),locked:true},
 box('Moved small',70,100,90,40),box('Moved large',735,600,165,60),box('Other',810,850,90,60),
]});
test('key alignment preserves locked reference and unrelated paths',()=>{
 for(const [axis,edge] of [['x','end'],['y','center']] as const){
  const base=fixture(),before=structuredClone(base);
  const aligned=layoutVectorPaths(base,[1,0,2],{kind:'align',axis,edge,to:'key',key:0});
  assert.ok(aligned.ok);
  assert.equal(aligned.graphic.paths[0],base.paths[0]);assert.equal(aligned.graphic.paths[3],base.paths[3]);
  for(const index of [1,2]){
   const b:NonNullable<ReturnType<typeof vectorGeometryBounds>>=vectorGeometryBounds(aligned.graphic.paths[index])!;
   assert.equal(axis==='x'?b.right:(b.top+b.bottom)/2,axis==='x'?610:370);
  }
  assert.deepEqual(base,before);
 }
});
test('hidden or clipped references and locked or linked moving paths fail closed',()=>{
 const base=fixture(),alignment={kind:'align',axis:'x',edge:'start',to:'key',key:0} as const;
 assert.equal(layoutVectorPaths(base,[0],alignment).ok,false);
 assert.equal(layoutVectorPaths({...base,paths:base.paths.map((p,i)=>i===0?{...p,hidden:true}:p)},[1],alignment).ok,false);
 assert.equal(layoutVectorPaths({...base,paths:base.paths.map((p,i)=>i===2?{...p,locked:true}:p)},[1,2],alignment).ok,false);
 assert.equal(layoutVectorPaths({...base,clips:[{source:0,target:3}]},[1],alignment).ok,false);
 assert.equal(layoutVectorPaths({...base,clips:[{source:3,target:2}]},[1,2],alignment).ok,false);
});

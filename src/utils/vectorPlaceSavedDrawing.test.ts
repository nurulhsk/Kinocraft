import {MAX_VECTOR_PATHS} from './vectorLimits';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {placeSavedDrawing,savedDrawingCenter} from './vectorPlaceSavedDrawing';
import {prepareOutlineEdit} from './vectorPathOutline';
import {reconcileGroupedArtwork} from './vectorGroup';
const rectangle=(name:string,pathId:string,x:number,y:number):VectorPath=>({name,pathId,closed:true,fill:'#334455',stroke:'none',width:0,
 nodes:[{x,y,out:[x+20,y]},{x:x+100,y},{x:x+100,y:y+100},{x,y:y+100}],
});
const source:VectorGraphic={title:'Source',paths:[
 {...rectangle('Mask','shared-1',100,100),appearance:{opacity:0}},rectangle('Ink','shared-2',150,150),
],groups:[{id:'shared-group',name:'কপি',members:['shared-1','shared-2']}],clips:[{source:0,target:1,rule:'evenodd'}]};
const current:VectorGraphic={...source,title:'Current',paths:source.paths.map(p=>({...p,locked:true}))};
test('places linked saved artwork precisely with fresh IDs, without changing current or saved artwork',()=>{
 const before=JSON.stringify(current),original=JSON.stringify(source);
 assert.deepEqual(savedDrawingCenter(source),{x:175,y:175});
 const added=placeSavedDrawing(current,source,{x:500,y:600});
 assert.equal(added.index,3);assert.equal(added.count,2);assert.equal(added.graphic.title,'Current');
 assert.deepEqual(added.graphic.paths[2].nodes[0],{x:425,y:525,out:[445,525]});
 assert.deepEqual(added.graphic.paths[3].nodes[0],{x:475,y:575,out:[495,575]});
 assert.equal(added.graphic.paths[0],current.paths[0]);
 assert.deepEqual(added.graphic.clips,[{source:0,target:1,rule:'evenodd'},{source:2,target:3,rule:'evenodd'}]);
 assert.deepEqual(added.graphic.groups?.[1],{id:'placed-group-1',name:'কপি',members:['placed-path-1','placed-path-2']});
 assert.deepEqual(prepareOutlineEdit(current,reconcileGroupedArtwork(current,added.graphic)),added.graphic);
 assert.equal(JSON.stringify(current),before);assert.equal(JSON.stringify(source),original);
 assert.throws(()=>placeSavedDrawing(current,source,{x:0,y:0}),/outside the artboard/);
 assert.throws(()=>placeSavedDrawing(current,source,{x:NaN,y:200}),/Enter a center/);
 assert.throws(()=>placeSavedDrawing({title:'Full',paths:Array.from({length:MAX_VECTOR_PATHS-1},(_,i)=>rectangle('Path','id-'+i,100,100))},source,{x:500,y:500}),new RegExp(`${MAX_VECTOR_PATHS}-path`));
});

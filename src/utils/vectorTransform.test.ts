import test from 'node:test';
import assert from 'node:assert/strict';
import {validateVectorGraphic, type VectorGraphic} from './vectorForge';
import {transformVectorPath, vectorAnchorBounds, type VectorTransform} from './vectorTransform';
const g:VectorGraphic={title:'Curve',paths:[
 {name:'Selected',closed:false,fill:'none',stroke:'#ffffff',width:3,nodes:[{x:100,y:200,out:[150,210]},{x:300,y:400,in:[280,390]}]},
 {name:'Untouched',closed:false,fill:'none',stroke:'#ffffff',width:3,nodes:[{x:90,y:200},{x:200,y:260}]},
]};
const run=(op:VectorTransform)=>{
 const previous=structuredClone(g);
 const result=transformVectorPath(g,0,op); assert.ok(result.ok);
 assert.deepEqual(g,previous); assert.equal(result.graphic.paths[1],g.paths[1]);
 validateVectorGraphic(result.graphic);
 return result.graphic.paths[0].nodes;
};
test('translation transforms only selected path while moving absolute handles',()=>{
 assert.deepEqual(run({kind:'translate',x:25,y:-20}),[{x:125,y:180,out:[175,190]},{x:325,y:380,in:[305,370]}]);
});
test('rotation applies screen-space clockwise transform around selection center',()=>{
 assert.deepEqual(vectorAnchorBounds(g.paths[0]),{left:100,top:200,right:300,bottom:400});
 assert.deepEqual(run({kind:'rotate',degrees:90}),[{x:300,y:200,out:[290,250]},{x:100,y:400,in:[110,380]}]);
});
test('nonuniform scale around explicit pivot preserves relative shape',()=>{
 assert.deepEqual(run({kind:'scale',x:2,y:.5,pivot:[100,200]}),[{x:100,y:200,out:[200,205]},{x:500,y:300,in:[460,295]}]);
});
test('mirrors anchors and Bézier handles along either axis without switching node order',()=>{
 assert.deepEqual(run({kind:'mirror',direction:'horizontal'}),[{x:300,y:200,out:[250,210]},{x:100,y:400,in:[120,390]}]);
 assert.deepEqual(run({kind:'mirror',direction:'vertical'}),[{x:100,y:400,out:[150,390]},{x:300,y:200,in:[280,210]}]);
});
test('rejects out of bounds or invalid input without clipping or mutating source',()=>{
 const copy=structuredClone(g);
 assert.deepEqual(transformVectorPath(g,0,{kind:'translate',x:-200,y:0}),{ok:false,message:'Transform would move an anchor outside the artboard.'});
 assert.equal(transformVectorPath(g,0,{kind:'scale',x:0,y:1}).ok,false);
 assert.equal(transformVectorPath(g,0,{kind:'rotate',degrees:NaN}).ok,false);
 assert.equal(transformVectorPath(g,8,{kind:'translate',x:0,y:0}).ok,false);
 const longHandle=structuredClone(g);longHandle.paths[0].nodes[0].out=[-990,300];
 assert.deepEqual(transformVectorPath(longHandle,0,{kind:'translate',x:-11,y:0}),{ok:false,message:'Transform would move a curve handle outside the editable range.'});
 assert.deepEqual(g,copy);
});

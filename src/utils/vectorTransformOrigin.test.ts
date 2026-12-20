import assert from 'node:assert/strict';
import test from 'node:test';
import type {VectorPath} from './vectorForge';
import {vectorTransformOrigin} from './vectorTransformOrigin';
import {transformVectorPath} from './vectorTransform';

const p:VectorPath={name:'Curve',nodes:[{x:300,y:300,out:[420,325]},{x:500,y:400,in:[410,375]}],closed:false,fill:'none',stroke:'#555555',width:14};
test('default origin and strict world range for custom origin',()=>{
 assert.deepEqual(vectorTransformOrigin(p,undefined),[400,350]);
 assert.deepEqual(vectorTransformOrigin(p,['0','1000']),[0,1000]);
 for(const values of [['','1'],['1001','50'],['200','NaN'],['Infinity','0']] as const)assert.equal(vectorTransformOrigin(p,values),undefined);
});
test('successive exact transforms around same custom origin keep Bézier control and stroke width',()=>{
 const pivot=vectorTransformOrigin(p,['200','200']);
 const r=transformVectorPath({title:'test',paths:[p]},0,{kind:'rotate',degrees:90,pivot});
 assert.ok(r.ok);
 assert.deepEqual(r.graphic.paths[0].nodes[0],{x:100,y:300,out:[75,420]});
 const scale=transformVectorPath(r.graphic,0,{kind:'scale',x:.5,y:.5,pivot});
 assert.ok(scale.ok);assert.deepEqual(scale.graphic.paths[0].nodes[0],{x:150,y:250,out:[137.5,310]});
 assert.equal(scale.graphic.paths[0].width,14);
});

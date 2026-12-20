import assert from 'node:assert/strict';
import {test} from 'node:test';
import {splitVectorSegment,validateVectorGraphic,type VectorGraphic} from './vectorForge';
import {transformVectorPath} from './vectorTransform';
import {vectorGeometryBounds,layoutVectorPaths} from './vectorLayout';

const shape:VectorGraphic={title:'Compound',paths:[{name:'Ring',closed:true,fillRule:'evenodd',fill:'#ff5500',stroke:'none',width:0,
 nodes:[{x:100,y:100},{x:600,y:100},{x:600,y:600},{x:100,y:600}],
 contours:[[{x:200,y:200,out:[400,0]},{x:500,y:200,in:[400,0]},{x:500,y:500},{x:200,y:500}]],
}]};
test('exact geometry bounds, transform, layout and curve splitting traverse all contours',()=>{
 assert.equal(vectorGeometryBounds(shape.paths[0])?.top,50);
 const tr=transformVectorPath(shape,0,{kind:'translate',x:20,y:30});
 assert.ok(tr.ok);assert.deepEqual(tr.graphic.paths[0].contours?.[0][0],{x:220,y:230,out:[420,30]});
 const layout=layoutVectorPaths(shape,[0],{kind:'align',axis:'x',edge:'start',to:'canvas'});
 assert.ok(layout.ok);assert.equal(layout.graphic.paths[0].contours?.[0][0].x,100);
 const split=splitVectorSegment(shape.paths[0],0,.5,1);
 assert.deepEqual(split.nodes,shape.paths[0].nodes);
 assert.deepEqual(split.contours?.[0][1],{x:387.5,y:50,in:[350,50],out:[425,50]});
});
test('compound shells validate closed contour lengths, total anchor count and fill rule',()=>{
 assert.equal(validateVectorGraphic(shape).paths[0].contours?.length,1);
 assert.throws(()=>validateVectorGraphic({...shape,paths:[{...shape.paths[0],closed:false}]}),/closed contours/);
 assert.throws(()=>validateVectorGraphic({...shape,paths:[{...shape.paths[0],fillRule:'other'}]}),/fill rule/);
 assert.throws(()=>validateVectorGraphic({...shape,paths:[{...shape.paths[0],contours:[[{x:0,y:0}]]}]}),/contour length/);
 assert.throws(()=>validateVectorGraphic({...shape,paths:[{...shape.paths[0],contours:Array.from({length:6},()=>Array.from({length:48},()=>({x:0,y:0})))}]}),/too many/);
});

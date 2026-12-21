import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pathData,validateVectorGraphic} from './vectorForge';
import {vectorDraggedShape,vectorShapeDragBox} from './vectorDragShape';
const normal={square:false,center:false};
const square={square:true,center:false};
const center={square:false,center:true};

test('reverse drag produces positive dimensions with the correct top-left',()=>{
  assert.deepEqual(vectorShapeDragBox({x:800,y:500},{x:100,y:120},normal),{x:100,y:120,width:700,height:380});
});
test('Shift follows the dominant delta without changing aspect at artboard bounds',()=>{
  assert.deepEqual(vectorShapeDragBox({x:800,y:500},{x:1200,y:600},square),{x:800,y:500,width:200,height:200});
  assert.deepEqual(vectorShapeDragBox({x:250,y:250},{x:150,y:100},square),{x:100,y:100,width:150,height:150});
});
test('Alt preserves the center and Shift + Alt preserves center and aspect together',()=>{
  const start={x:900,y:300},end={x:850,y:600};
  assert.deepEqual(vectorShapeDragBox(start,end,center),{x:850,y:0,width:100,height:600});
  assert.deepEqual(vectorShapeDragBox(start,end,{square:true,center:true}),{x:800,y:200,width:200,height:200});
});
test('CSS-pixel minimum is independent of model size, keyboard creation needs no screen sample',()=>{
  const start={x:100,y:100},end={x:300,y:400};
  assert.equal(vectorDraggedShape('ellipse',start,end,normal,{screenDistance:3.99}),undefined);
  assert.ok(vectorDraggedShape('ellipse',start,end,normal,{screenDistance:4}));
  assert.ok(vectorDraggedShape('ellipse',start,end,normal));
  assert.equal(vectorDraggedShape('ellipse',start,start,normal,{screenDistance:100}),undefined);
});
test('both results are editable primitive paths and a requested radius is bounded',()=>{
  const start={x:11,y:22},end={x:20,y:35};
  const box=vectorDraggedShape('rectangle',start,end,normal,{radius:100})!;
  const oval=vectorDraggedShape('ellipse',start,end,normal)!;
  assert.equal(box.nodes.length,6);
  assert.equal(oval.nodes.length,4);
  assert.equal((pathData(oval).match(/ C /g)??[]).length,4);
  assert.equal(validateVectorGraphic({title:'Boxes',paths:[box,oval]}).paths.length,2);
});

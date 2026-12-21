import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pathData,validateVectorGraphic} from './vectorForge';
import {makeVectorPrimitive} from './vectorPrimitives';
const box={x:100,y:200,width:400,height:200};
const xy=(p:{x:number;y:number})=>[p.x,p.y];
const count=(s:string,c:string)=>s.split(c).length-1;

test('ellipse has four editable cubic segments at supplied position and size',()=>{
  const p=makeVectorPrimitive({...box,kind:'ellipse'});
  assert.deepEqual(p.nodes.map(xy),[[300,200],[500,300],[300,400],[100,300]]);
  assert.equal(count(pathData(p),' C '),4);
  assert.equal(pathData(p).endsWith(' Z'),true);
});

test('square-corner and rounded rectangles retain exact straight sides and cubic corners',()=>{
  const square=makeVectorPrimitive({...box,kind:'rectangle',radius:0});
  assert.equal(pathData(square),'M 100 200 L 500 200 L 500 400 L 100 400 L 100 200 Z');
  const rounded=makeVectorPrimitive({...box,kind:'rectangle',radius:25});
  assert.deepEqual(rounded.nodes.map(xy),[[125,200],[475,200],[500,225],[500,375],[475,400],[125,400],[100,375],[100,225]]);
  assert.equal(count(pathData(rounded),' C '),4);
  assert.equal(count(pathData(rounded),' L '),4);
});
test('maximum radius avoids duplicate and zero-length straight segments, even with fractional placement',()=>{
  const pill=makeVectorPrimitive({...box,x:100.13,y:200.1111,kind:'rectangle',radius:100});
  assert.equal(pill.nodes.length,6);
  assert.equal(count(pathData(pill),' L '),2);
  const circle=makeVectorPrimitive({...box,width:200,x:0.1,y:0.2,kind:'rectangle',radius:100});
  assert.equal(circle.nodes.length,4);
  assert.equal(count(pathData(circle),' L '),0);
});
test('variable polygon and star point counts and inner radius are geometric, not presets',()=>{
  const polygon=makeVectorPrimitive({...box,kind:'polygon',sides:7});
  const spec={...box,kind:'star' as const,points:6};
  const a=makeVectorPrimitive({...spec,innerRatio:.25});
  const b=makeVectorPrimitive({...spec,innerRatio:.6});
  assert.deepEqual(xy(polygon.nodes[0]),[300,200]);
  assert.equal(polygon.nodes.length,7);
  assert.equal(a.nodes.length,12);
  assert.deepEqual(a.nodes.filter((_,i)=>i%2===0),b.nodes.filter((_,i)=>i%2===0));
  assert.notDeepEqual(a.nodes[1],b.nodes[1]);
  assert.equal(validateVectorGraphic({title:'Primitives',paths:[a,b,polygon]}).paths.length,3);
});
test('invalid dimensions, radius, counts, ratio and style fail closed',()=>{
  const e={...box,kind:'ellipse' as const};
  assert.throws(()=>makeVectorPrimitive({...e,width:.01}),/artboard/);
  assert.throws(()=>makeVectorPrimitive({...e,x:900}),/artboard/);
  assert.throws(()=>makeVectorPrimitive({...box,kind:'rectangle',radius:101}),/radius/);
  assert.throws(()=>makeVectorPrimitive({...box,kind:'polygon',sides:49}),/48/);
  assert.throws(()=>makeVectorPrimitive({...box,kind:'star',points:25,innerRatio:.5}),/24/);
  assert.throws(()=>makeVectorPrimitive({...box,kind:'star',points:7,innerRatio:1}),/5–95%/);
  assert.throws(()=>makeVectorPrimitive(e,{fill:'red',stroke:'none',width:0}),/style/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_VECTOR_GRADIENT_RENDER_STOPS,validateVectorGradient,vectorGradientDefinition,vectorGradientSvg,type EditableVectorGradient,type VectorGradientStop} from './vectorGradient';
import {createKinoVectorDocument,parseKinoVectorDocument} from './vectorForgeDocument';
import {recoveryDrawing} from './vectorForgeRecovery';
import type {VectorPath} from './vectorForge';
const linear=(stops:VectorGradientStop[]):EditableVectorGradient=>({kind:'linear',angle:90,stops});
const left={offset:0,color:'#000000',opacity:.2},right={offset:1,color:'#ffffff',opacity:.8};

test('legacy and default gradients emit exactly their original two stops with no extra data',()=>{
 const plain=linear([left,right]);
 const defaults=linear([{...left,midpoint:.5,easing:'linear'},right]);
 const expected=[{offset:0,stopColor:'#000000',stopOpacity:.2},{offset:1,stopColor:'#ffffff',stopOpacity:.8}];
 assert.deepEqual(vectorGradientDefinition(plain).stops,expected);
 assert.deepEqual(vectorGradientDefinition(defaults).stops,expected);
 assert.deepEqual(validateVectorGradient(defaults),plain);
 assert.equal(vectorGradientDefinition({from:'#ededed',to:'#444488',angle:90}).stops.length,2);
});
test('the explicit midpoint is exactly the half color/alpha mix for every curve',()=>{
 for(const easing of ['linear','smooth','ease-in','ease-out'] as const){
  const authored=linear([{...left,easing,midpoint:.23},right]);
  const def=vectorGradientDefinition(authored);
  const mid=def.stops.find(stop=>stop.offset===.23);
  assert.deepEqual(mid,{offset:.23,stopColor:'#808080',stopOpacity:.5});
  assert.equal(authored.stops.length,2);
  assert.equal(vectorGradientSvg(authored,'g1').includes('<stop offset="0.23" stop-color="#808080" stop-opacity="0.5"/>'),true);
 }
 assert.notDeepEqual(vectorGradientDefinition(linear([{...left,easing:'ease-in'},right])).stops,
  vectorGradientDefinition(linear([{...left,easing:'ease-out'},right])).stops);
});
test('duplicate hard stops are unchanged and only bounded render-only stops are inserted',()=>{
 const authored=Array.from({length:12},(_,i):VectorGradientStop=>({offset:i/11,color:i%2?'#fffafa':'#112233',midpoint:.29,easing:'smooth'}));
 const stops=vectorGradientDefinition(linear(authored)).stops;
 assert.equal(stops.length,MAX_VECTOR_GRADIENT_RENDER_STOPS);
 assert.equal(authored.length,12);
 const sharp=linear([left,{...left,offset:.5,easing:'smooth'},{...right,offset:.5},right]);
 const edges=vectorGradientDefinition(sharp).stops;
 assert.equal(edges.length,4);assert.deepEqual(edges.filter(a=>a.offset===.5).map(a=>a.stopColor),['#000000','#ffffff']);
});
test('native/recovery store only authored metadata and reject invalid interpolation inputs',()=>{
 const path:VectorPath={name:'Painted gradient',closed:true,fill:'none',stroke:'none',width:0,nodes:[{x:20,y:20},{x:300,y:20},{x:300,y:300}],
  paintStack:[{kind:'gradient',gradient:{kind:'radial',centerX:25,centerY:60,radius:90,stops:[{...left,easing:'ease-out',midpoint:.65},right]}}]};
 const doc=createKinoVectorDocument({title:'Gradient curves',paths:[path]});
 assert.deepEqual(parseKinoVectorDocument(JSON.stringify(doc)),doc);
 assert.deepEqual(recoveryDrawing(doc.graphic).paths[0].paintStack,path.paintStack);
 for(const invalid of [{midpoint:.01},{midpoint:Infinity},{easing:'unknown'}])
  assert.throws(()=>validateVectorGradient(linear([{...left,...invalid} as VectorGradientStop,right])));
});

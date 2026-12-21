import assert from 'node:assert/strict';
import test from 'node:test';
import {generateVectorGraphic,replaceVectorPath,validateVectorGraphic,vectorSvg} from './vectorForge';
import {DEFAULT_VECTOR_INNER_SHADOW} from './vectorInnerShadow';
import {DEFAULT_VECTOR_PATTERN} from './vectorPattern';

const path=(x:number)=>({name:'Current',closed:true,fill:'#336699',stroke:'none',width:0,
 nodes:[{x,y:100},{x:x+100,y:100},{x:x+40,y:300}]});
const original=validateVectorGraphic({title:'Artwork',paths:[{...path(40),paintStack:[
 {kind:'gradient',gradient:{from:'#112233',to:'#445566',angle:30}},
 {kind:'pattern',pattern:DEFAULT_VECTOR_PATTERN},
 ],innerShadow:DEFAULT_VECTOR_INNER_SHADOW},path(600)]});
const proposed=validateVectorGraphic({title:'New',paths:[{...path(100),fill:'#cc0000'}]});

test('shape-only revision changes only anchors, not pattern, gradient, shadow, or other paths',()=>{
 const next=replaceVectorPath(original,0,proposed,'shape');
 assert.deepEqual(next.paths[0],{...original.paths[0],nodes:proposed.paths[0].nodes});
 assert.equal(next.paths[0].paintStack,original.paths[0].paintStack);
 assert.equal(next.paths[1],original.paths[1]);
 const svg=vectorSvg(next);
 assert.match(svg,/<linearGradient/);assert.match(svg,/<pattern/);assert.match(svg,/inner-shadow-painted/);
 const redrawn=replaceVectorPath(original,0,proposed,'redraw');
 assert.equal(redrawn.paths[0].fill,'#cc0000');
 assert.equal(redrawn.paths[0].paintStack,undefined);
 assert.equal(redrawn.paths[0].innerShadow,undefined);
});
test('shape-only local request retries topology changes without modifying original art',async t=>{
 const before=vectorSvg(original);
 const calls:string[]=[];
 t.mock.method(globalThis,'fetch',async(url:string,init?:RequestInit)=>{
  if(url.endsWith('/api/tags'))return new Response(JSON.stringify({models:[{name:'offline:latest',size:20000000}]}));
  calls.push(JSON.parse(String(init?.body)).messages[0].content);
  const bad={title:'Changed closure',paths:[{...path(100),closed:false,stroke:'#336699',width:3}]};
  return new Response(JSON.stringify({message:{content:JSON.stringify(bad)}}));
 });
 await assert.rejects(generateVectorGraphic('Move the anchors','offline',new AbortController().signal,
  {graphic:original,index:0,mode:'shape'}),/No artwork was changed/);
 assert.equal(calls.length,2);
 assert.match(calls[0],/Shape-only mode/);
 assert.match(calls[1],/Correction for this retry: Return one contour only/);
 assert.equal(vectorSvg(original),before);
});

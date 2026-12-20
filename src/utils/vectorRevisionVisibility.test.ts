import test from 'node:test';
import assert from 'node:assert/strict';
import {generateVectorGraphic,readGeneratedDrawing,replaceVectorPath,validateVectorGraphic,vectorSvg} from './vectorForge';

const solid={name:'Redrawn part',closed:true,fill:'#336699',stroke:'none',width:0,
 nodes:[{x:40,y:40},{x:320,y:160},{x:40,y:270}]};
const collapsed={...solid,fill:'none',stroke:'#ee0000',width:10,nodes:[{x:40,y:40},{x:180,y:100},{x:320,y:160}]};
const sparse={...solid,nodes:[{x:40,y:40},{x:44,y:40},{x:40,y:44}]};
const doc=(path:typeof solid)=>({title:'Editable part',paths:[path]});
const output=(path:typeof solid)=>readGeneratedDrawing(JSON.stringify(doc(path)),.01);
const reply=(path:typeof solid)=>new Response(JSON.stringify({message:{content:JSON.stringify(doc(path))}}));
const models=()=>new Response(JSON.stringify({models:[{name:'offline:latest',size:20000000}]}));

test('temporary stroke cannot conceal loss of the retained fill; deliberately sparse visible fills remain valid',()=>{
 const original=validateVectorGraphic(doc(solid));
 assert.throws(()=>replaceVectorPath(original,0,output(collapsed),'shape'),/original paint invisible/);
 assert.match(vectorSvg(replaceVectorPath(original,0,output(sparse),'shape')),/M 40 40 L 44 40/);
 assert.match(vectorSvg(replaceVectorPath(original,0,output(collapsed),'redraw')),/#ee0000/);
 // An intentionally hidden original remains hidden, not forced into sight.
 const hidden=validateVectorGraphic(doc({...solid,...{hidden:true}}));
 assert.equal(replaceVectorPath(hidden,0,output(collapsed),'shape').paths[0].hidden,true);
});

test('invisible-after-restoring-paint triggers a bounded correction using fixed local feedback',async t=>{
 const original=validateVectorGraphic(doc(solid)), before=vectorSvg(original), requests:string[]=[];
 t.mock.method(globalThis,'fetch',async(url:string,init?:RequestInit)=>{
  if(url.endsWith('/api/tags'))return models();
  requests.push(JSON.parse(String(init?.body)).messages[0].content);
  return reply(requests.length===1?collapsed:sparse);
 });
 const corrected=await generateVectorGraphic('Make this shape much smaller','offline',new AbortController().signal,
  {graphic:original,index:0,mode:'shape'});
 assert.equal(requests.length,2);
 assert.match(requests[1],/temporary response strokes do not count/);
 assert.doesNotMatch(requests[1],/#ee0000/);
 assert.match(vectorSvg(corrected),/M 40 40 L 44 40/);
 assert.equal(vectorSvg(original),before);
});

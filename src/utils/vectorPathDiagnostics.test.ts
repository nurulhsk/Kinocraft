import {MAX_VECTOR_PATHS} from './vectorLimits';
import assert from 'node:assert/strict';
import test from 'node:test';
import {generateVectorGraphic,readGeneratedDrawing,validateVectorGraphic,type VectorGraphic} from './vectorForge';
import {VectorCompositionError,vectorCompositionRetry} from './vectorComposition';

const vessel={name:'Vessel',closed:true,fill:'#336699',stroke:'none',width:0,
 nodes:[{x:120,y:120},{x:480,y:120},{x:460,y:530},{x:140,y:530}]};
const original=validateVectorGraphic({title:'Current art',paths:[vessel]});
const sentinel='DO NOT ECHO RAW RESPONSE';
const badPath={name:sentinel,closed:true,fill:'#abcabc',stroke:'none',width:0,nodes:[{x:120,y:120},{x:480,y:120},{x:460,y:sentinel}]};
const firstBad={title:'Model output',paths:[vessel,badPath]};
const ready=()=>new Response(JSON.stringify({models:[{name:'offline:latest',size:20000000}]}));
const reply=(doc:unknown)=>new Response(JSON.stringify({message:{content:JSON.stringify(doc)}}));

test('structured failures report bounded local 1-based indices and preserve strict editor errors',()=>{
 assert.throws(()=>readGeneratedDrawing(JSON.stringify(firstBad)),(e:unknown)=>e instanceof VectorCompositionError&&e.pathNumber===2&&!e.message.includes(sentinel));
 assert.throws(()=>validateVectorGraphic(firstBad),(e:unknown)=>e instanceof Error&&!(e instanceof VectorCompositionError));
 for(const bound of [0,MAX_VECTOR_PATHS+1,Infinity,1.5])assert.doesNotMatch(vectorCompositionRetry(new VectorCompositionError('geometry',sentinel,bound)),/1-based|DO NOT ECHO/);
 assert.throws(()=>readGeneratedDrawing(JSON.stringify({title:sentinel,paths:[]})),(e:unknown)=>e instanceof VectorCompositionError&&e.pathNumber===undefined);
 const invalidPaint={...vessel,fill:'invalid paint'};
 assert.throws(()=>readGeneratedDrawing(JSON.stringify({title:'Full path budget',paths:[...Array(MAX_VECTOR_PATHS-1).fill(vessel),invalidPaint]})),(e:unknown)=>e instanceof VectorCompositionError&&e.pathNumber===MAX_VECTOR_PATHS);
});
test('actual localhost correction names a failed path but never copies raw content',async t=>{
 const sent:string[]=[];
 t.mock.method(globalThis,'fetch',async(url:string,init?:RequestInit)=>{
  if(url.endsWith('/api/tags'))return ready();
  sent.push(JSON.parse(String(init?.body)).messages[0].content);
  return reply(sent.length===1?firstBad:{title:'Corrected',paths:[vessel,{...vessel,name:'Handle'}]});
 });
 const valid=await generateVectorGraphic('Draw a vessel with a handle','offline',new AbortController().signal);
 assert.equal(valid.paths.length,2);
 assert.equal(sent.length,2);
 assert.doesNotMatch(sent[0],/Correction for this retry/);
 assert.match(sent[1],/path 2 \(1-based drawing order\)/);
 assert.doesNotMatch(sent[1],/DO NOT ECHO|Model output|Vessel/);
});
test('invalid selected-path revision never mutates current art and gives bounded feedback',async t=>{
 const snapshot=JSON.stringify(original), sent:string[]=[];
 t.mock.method(globalThis,'fetch',async(url:string,init?:RequestInit)=>{
  if(url.endsWith('/api/tags'))return ready();
  sent.push(JSON.parse(String(init?.body)).messages[0].content);
  return reply(sent.length===1?{title:'Two paths',paths:[vessel,vessel]}:{title:'Invalid',paths:[badPath]});
 });
 await assert.rejects(generateVectorGraphic('Narrow it','offline',new AbortController().signal,{graphic:original as VectorGraphic,index:0}),/path 1\. No artwork was changed/);
 assert.equal(JSON.stringify(original),snapshot);
 assert.match(sent[1],/Correction for this retry: Return exactly one path/);
 assert.doesNotMatch(sent[1],/Two paths|DO NOT ECHO/);
});

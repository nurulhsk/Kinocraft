import test from 'node:test';
import assert from 'node:assert/strict';
import {generateVectorGraphic,validateVectorGraphic,vectorSvg} from './vectorForge';

const sentinel='PRIVATE_RAW_LOCAL_RESPONSE';
const models=()=>new Response(JSON.stringify({models:[{name:'offline:latest',size:20000000}]}));
const doc=validateVectorGraphic({title:'Original',paths:[{name:'Shape',closed:true,fill:'#336699',stroke:'none',width:0,
 nodes:[{x:40,y:40},{x:320,y:160},{x:40,y:270}]}]});
test('bad local model list reports safe specific guidance without echoing its response or calling the model',async t=>{
 const replies=[sentinel,'null','[]','{"modelz":[]}'];
 const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(replies.shift()));
 for(let i=0;i<4;i++)await assert.rejects(generateVectorGraphic('Draw vessel','offline',new AbortController().signal),
  (e:unknown)=>e instanceof Error&&/readable model list/.test(e.message)&&!e.message.includes(sentinel));
 assert.equal(fetch.mock.callCount(),4);
 for(const {arguments:[url]} of fetch.mock.calls)assert.match(String(url),/\/api\/tags$/);
});
test('bad local chat envelope shows concise safe failure, retains original and sends no correction',async t=>{
 const malformed=[sentinel,'null',JSON.stringify({error:sentinel})]; const original=vectorSvg(doc);let calls=0;
 t.mock.method(globalThis,'fetch',async(url:string)=>url.endsWith('/api/tags')?models():(calls++,new Response(malformed.shift())));
 for(let i=0;i<3;i++)await assert.rejects(generateVectorGraphic('Adjust the vessel','offline',new AbortController().signal,{graphic:doc,index:0,mode:'shape'}),
  (e:unknown)=>e instanceof Error&&/readable drawing response. No artwork was changed/.test(e.message)&&!e.message.includes(sentinel));
 assert.equal(calls,3);assert.equal(vectorSvg(doc),original);
});
test('abort kept as AbortError if local JSON body fails to finish',async t=>{
 const controller=new AbortController();
 t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>{
  controller.abort();throw Error(sentinel);
 }}));
 await assert.rejects(generateVectorGraphic('Draw vessel','offline',controller.signal),{name:'AbortError'});
});

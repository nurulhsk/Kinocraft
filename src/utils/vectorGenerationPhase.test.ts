import assert from 'node:assert/strict';
import test from 'node:test';
import {generateVectorGraphic,type VectorGenerationPhase} from './vectorForge';

const ready=()=>new Response(JSON.stringify({models:[{name:'offline:latest',size:20000000}]}));
const artwork={title:'Water vessel',paths:[{name:'Vessel',closed:true,fill:'#336699',stroke:'none',width:0,
  nodes:[{x:120,y:120},{x:480,y:120},{x:460,y:530},{x:140,y:530}]}]};
const response=(content:string)=>new Response(JSON.stringify({message:{content}}));
function gate<T>(){
  let resolve!:(value:T)=>void;
  return {promise:new Promise<T>(r=>{resolve=r;}),resolve:(value:T)=>resolve(value)};
}
test('phases follow gated connection, drawing and a real validation correction',async t=>{
  const tags=gate<Response>(),drawing=gate<Response>(),correction=gate<Response>();
  const drawStarted=gate<void>(),correctionStarted=gate<void>();
  const phases:VectorGenerationPhase[]=[];
  let count=0;
  t.mock.method(globalThis,'fetch',()=>++count===1 ? tags.promise : count===2
    ? (drawStarted.resolve(),drawing.promise) : (correctionStarted.resolve(),correction.promise));
  const run=generateVectorGraphic('Draw a water vessel','offline',new AbortController().signal,undefined,undefined,phase=>phases.push(phase));
  assert.deepEqual(phases,['connecting']);
  tags.resolve(ready());await drawStarted.promise;
  assert.deepEqual(phases,['connecting','drawing']);
  drawing.resolve(response('invalid fixture'));await correctionStarted.promise;
  assert.deepEqual(phases,['connecting','drawing','validating','correcting']);
  correction.resolve(response(JSON.stringify(artwork)));
  assert.equal((await run).title,artwork.title);
  assert.deepEqual(phases,['connecting','drawing','validating','correcting','validating']);
});
test('late validation or correction never runs after cancelling even if transport ignores abort',async t=>{
  const controller=new AbortController(),drawStarted=gate<void>(),drawing=gate<Response>();
  const phases:VectorGenerationPhase[]=[];
  const fetch=t.mock.method(globalThis,'fetch',(url:string)=>{
    if(url.endsWith('/api/tags'))return Promise.resolve(ready());
    drawStarted.resolve();return drawing.promise;
  });
  const run=generateVectorGraphic('Draw a water vessel','offline',controller.signal,undefined,undefined,phase=>phases.push(phase));
  await drawStarted.promise;controller.abort();drawing.resolve(response('invalid fixture'));
  await assert.rejects(run,{name:'AbortError'});
  assert.deepEqual(phases,['connecting','drawing']);
  assert.equal(fetch.mock.callCount(),2);
});

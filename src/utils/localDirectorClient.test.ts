import test from 'node:test';
import assert from 'node:assert/strict';
import {runLocalDirector,openLocalDirectorSession,removeLocalModelCache,localModelCached} from './localDirectorClient';

test('aborting a local generation immediately terminates its worker and suppresses late progress',async()=>{
 const old=globalThis.Worker;
 let created:MockWorker|undefined;
 let signalPosted!:()=>void;
 const posted=new Promise<void>(resolve=>{signalPosted=resolve;});
 class MockWorker{
  terminated=false;
  onmessage:any;
  onerror:any;
  constructor(){created=this;}
  postMessage(){signalPosted();}
  terminate(){this.terminated=true;}
 }
 try {
  globalThis.Worker=MockWorker as unknown as typeof Worker;
  const controller=new AbortController();const progress:string[]=[];
  const run=runLocalDirector(['A scene'],m=>progress.push(m),60000,controller.signal);
  await posted;
  controller.abort();
  const result=await run;
  assert.equal(result.direction,null);assert.match(result.status,/cancelled/);
  assert.equal(created?.terminated,true);
  created?.onmessage?.({data:{progress:'late progress'}});
  assert.deepEqual(progress,[]);
 } finally {globalThis.Worker=old;}
});

test('one worker stays open for plan and two real review messages, then closes',async()=>{
 const old=globalThis.Worker;let instances=0,posts=0,terminated=0;
 class MockWorker{onmessage:any;onerror:any;constructor(){instances++;}
 postMessage(data:any){posts++;queueMicrotask(()=>{if(data.review)this.onmessage({data:{requestId:data.requestId,reviewText:'[]'}});else this.onmessage({data:{requestId:data.requestId,text:JSON.stringify([{meaning:'The descent begins',emotion:'wonder',intention:'statement',subject:'submersible',action:'sinks',secondary:'trench floor',relation:'toward',setting:'sea',style:'blue vector',camera:'locked'}]),device:'fixture'}});});}
 terminate(){terminated++;}}
 try{globalThis.Worker=MockWorker as unknown as typeof Worker;const session=openLocalDirectorSession(['The descent begins'],()=>{},5000);
 assert.ok((await session.direction).direction);assert.equal(terminated,0);const r={engine:'type-motion',requestId:'review-a',sceneId:'s',context:{duration:1},allowedActions:{duration:[.9,1.1]}};
 assert.equal(await session.review([r]),'[]');assert.equal(await session.review([{...r,requestId:'review-b'}]),'[]');assert.equal(instances,1);assert.equal(posts,3);session.close();assert.equal(terminated,1);
 }finally{globalThis.Worker=old;}
});

const planText=JSON.stringify([{scene:1,meaning:'The descent begins',emotion:'wonder',intention:'statement',subject:'submersible',action:'sinks',secondary:'trench floor',relation:'toward',setting:'sea',style:'blue vector',camera:'locked'}]);
const reviewRequest={engine:'type-motion',requestId:'r',sceneId:'s',context:{duration:1},allowedActions:{duration:[.9,1.1]}};
test('one active session refuses a concurrent second model; progress flood is bounded and stale reply cannot commit',async()=>{
 const old=globalThis.Worker;let instances=0,terminated=0,instance:MockWorker|undefined;
 const progress:string[]=[];
 class MockWorker{onmessage:any;onerror:any;onmessageerror:any;constructor(){instances++;instance=this}
  postMessage(msg:any){queueMicrotask(()=>{
   for(let i=0;i<1000;i++)this.onmessage?.({data:{requestId:msg.requestId,progress:'loading '+i}});
   this.onmessage?.({data:{requestId:msg.requestId-1,text:'[]'}});
   this.onmessage?.({data:msg.review?{requestId:msg.requestId,reviewText:'[]'}:{requestId:msg.requestId,text:planText}});
  })}terminate(){terminated++}}
 try{
  globalThis.Worker=MockWorker as unknown as typeof Worker;
  const first=openLocalDirectorSession(['The descent begins'],m=>progress.push(m),5000);
  const second=openLocalDirectorSession(['Different scene'],()=>{},5000);
  assert.match((await second.direction).status,/already busy/);assert.equal((await second.direction).direction,null);
  assert.ok((await first.direction).direction);assert.equal(instances,1);assert.equal(progress.length,1);
  assert.equal(await first.review([reviewRequest]),'[]');
  first.close();assert.equal(terminated,1);assert.equal(instance?.onmessage,null);
 }finally{globalThis.Worker=old}
});
test('message decode error, malformed review and progress callback exception close model promptly',async()=>{
 const old=globalThis.Worker;
 let mode:'decode'|'review'|'progress'='decode',terminated=0;
 class MockWorker{onmessage:any;onerror:any;onmessageerror:any;
  postMessage(msg:any){queueMicrotask(()=>{
   if(mode==='decode')this.onmessageerror?.({});
   else if(mode==='progress')this.onmessage?.({data:{requestId:msg.requestId,progress:'upload'}});
   else this.onmessage?.({data:msg.review?{requestId:msg.requestId,text:planText}:{requestId:msg.requestId,text:planText}});
  })}terminate(){terminated++}}
 try{
  globalThis.Worker=MockWorker as unknown as typeof Worker;
  let session=openLocalDirectorSession(['The descent begins'],()=>{},5000);
  const decoded=await session.direction;assert.equal(decoded.direction,null);assert.match(decoded.status,/could not be decoded/);assert.equal(terminated,1);
  mode='review';session=openLocalDirectorSession(['The descent begins'],()=>{},5000);
  assert.ok((await session.direction).direction);
  await assert.rejects(()=>session.review([reviewRequest]),/unexpected response/);
  assert.equal(terminated,2);
  mode='progress';session=openLocalDirectorSession(['The descent begins'],()=>{throw Error('render callback error')},5000);
  const progress=await session.direction;assert.equal(progress.direction,null);assert.match(progress.status,/progress callback failed/);
  assert.equal(terminated,3);
 }finally{globalThis.Worker=old}
});
test('stalled browser cache lookup settles on cancellation without creating a worker',async()=>{
 await removeLocalModelCache();
 const old=globalThis.Worker,descriptor=Object.getOwnPropertyDescriptor(globalThis,'caches');let instances=0;
 class MockWorker{constructor(){instances++}}
 try{
  Object.defineProperty(globalThis,'caches',{configurable:true,value:{keys:()=>new Promise(()=>{})}});
  globalThis.Worker=MockWorker as unknown as typeof Worker;
  const controller=new AbortController();const session=openLocalDirectorSession(['The descent begins'],()=>{},5000,controller.signal);
  controller.abort();
  const result=await session.direction;assert.equal(result.direction,null);assert.match(result.status,/cancelled/);assert.equal(instances,0);
 }finally{globalThis.Worker=old;if(descriptor)Object.defineProperty(globalThis,'caches',descriptor);else delete (globalThis as any).caches;}
});
test('stalled cache lookup obeys bounded timeout and never starts a heavy model',async()=>{
 await removeLocalModelCache();
 const old=globalThis.Worker,descriptor=Object.getOwnPropertyDescriptor(globalThis,'caches');let instances=0;
 class MockWorker{constructor(){instances++}}
 try{
  Object.defineProperty(globalThis,'caches',{configurable:true,value:{keys:()=>new Promise(()=>{})}});
  globalThis.Worker=MockWorker as unknown as typeof Worker;
  const result=await runLocalDirector(['The descent begins'],()=>{},25);
  assert.equal(result.direction,null);assert.match(result.status,/timed out/);assert.equal(instances,0);
 }finally{globalThis.Worker=old;if(descriptor)Object.defineProperty(globalThis,'caches',descriptor);else delete (globalThis as any).caches;}
});

const compactRow=(scene:number)=>({scene,subject:`subject ${scene}`,action:'sinks',relation:'toward',secondary:'the trench floor',setting:'open sea',emotion:'wonder',camera:'locked',motion:'sink',renderer:'vector',palette:['#062a4a','#7dd3fc']});
test('timeout keeps usable partial rows; rule direction fills the rest',async()=>{
 const old=globalThis.Worker;let terminated=0;
 const progress:string[]=[];
 class MockWorker{onmessage:any;onerror:any;onmessageerror:any;
  postMessage(msg:any){queueMicrotask(()=>{
   // Batch 1 of 2 finished, then generation stalls past the cap.
   this.onmessage?.({data:{requestId:msg.requestId,partialText:JSON.stringify([compactRow(1),compactRow(2)]),
    progress:'Qwen3 1.7B batch 1/2 done (scenes 1-2 of 5 planned) · elapsed 40s · ETA ~35s'}});
  })}terminate(){terminated++}}
 try{
  globalThis.Worker=MockWorker as unknown as typeof Worker;
  const result=await runLocalDirector(['One','Two','Three','Four','Five'],m=>progress.push(m),80);
  assert.equal(result.direction?.length,5);
  assert.equal(result.direction?.[0]?.subject,'subject 1');
  assert.equal(result.direction?.[1]?.engines?.vector?.draw,'subject 2 sinks toward the trench floor');
  assert.deepEqual(result.direction?.slice(2),[null,null,null]);
  assert.match(result.status,/planned 2 of 5 scenes, timed out/);
  assert.match(result.status,/rule direction filled the rest/);
  assert.equal(terminated,1);
  assert.ok(progress.some(m=>/batch 1\/2/.test(m)&&/ETA/.test(m)),progress.join(' | '));
 }finally{globalThis.Worker=old}
});
test('timeout with only failed partial batches still falls back to rules',async()=>{
 const old=globalThis.Worker;let terminated=0;
 class MockWorker{onmessage:any;onerror:any;onmessageerror:any;
  postMessage(msg:any){queueMicrotask(()=>{
   this.onmessage?.({data:{requestId:msg.requestId,partialText:JSON.stringify([null,null])}});
  })}terminate(){terminated++}}
 try{
  globalThis.Worker=MockWorker as unknown as typeof Worker;
  const result=await runLocalDirector(['One','Two','Three'],()=>{},80);
  assert.equal(result.direction,null);
  assert.match(result.status,/timed out/);
  assert.match(result.status,/rule-based direction only/);
  assert.equal(terminated,1);
 }finally{globalThis.Worker=old}
});

test('abort after finished batches keeps usable partial rows and terminates the worker',async()=>{
 const old=globalThis.Worker;let terminated=0,posted!:()=>void;
 const partialPosted=new Promise<void>(resolve=>{posted=resolve;});
 class MockWorker{onmessage:any;onerror:any;onmessageerror:any;
  postMessage(msg:any){queueMicrotask(()=>{
   this.onmessage?.({data:{requestId:msg.requestId,partialText:JSON.stringify([compactRow(1),compactRow(2)]),
    progress:'Qwen3 1.7B batch 1/2 done (scenes 1-2 of 5 planned)'}});
   posted();
  })}terminate(){terminated++}}
 try{
  globalThis.Worker=MockWorker as unknown as typeof Worker;
  const controller=new AbortController();
  const run=runLocalDirector(['One','Two','Three','Four','Five'],()=>{},60000,controller.signal);
  await partialPosted;
  controller.abort();
  const result=await run;
  assert.equal(result.direction?.length,5);
  assert.equal(result.direction?.[0]?.subject,'subject 1');
  assert.deepEqual(result.direction?.slice(2),[null,null,null]);
  assert.match(result.status,/planned 2 of 5 scenes before stopping \(cancelled\)/);
  assert.equal(terminated,1);
 }finally{globalThis.Worker=old}
});
test('cached status is memoized once weights are known cached; removal clears it',async()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'caches');
 let scans=0;
 try{
  await removeLocalModelCache();
  Object.defineProperty(globalThis,'caches',{configurable:true,value:{
   keys:async()=>{scans++;return ['transformers-cache'];},
   open:async()=>({keys:async()=>[{url:'https://huggingface.co/Agentic-Company/Qwen3-1.7B-ONNX-external-data/resolve/main/onnx/model_q4f16.onnx_data'}],delete:async()=>true}),
  }});
  assert.equal(await localModelCached(),true);
  assert.equal(await localModelCached(),true);
  assert.equal(scans,1); // second status check served from memo
  await removeLocalModelCache();
  assert.equal(await localModelCached(),true);
  assert.ok(scans>1); // removal invalidated the memo, rescan happened
 }finally{
  await removeLocalModelCache().catch(()=>0);
  if(descriptor)Object.defineProperty(globalThis,'caches',descriptor);else delete (globalThis as any).caches;
 }
});

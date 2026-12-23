import test from 'node:test';
import assert from 'node:assert/strict';
import {runLocalDirector,openLocalDirectorSession} from './localDirectorClient';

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
 postMessage(data:any){posts++;queueMicrotask(()=>{if(data.review)this.onmessage({data:{reviewText:'[]'}});else this.onmessage({data:{text:JSON.stringify([{meaning:'The descent begins',emotion:'wonder',intention:'statement',subject:'submersible',action:'sinks',secondary:'trench floor',relation:'toward',setting:'sea',style:'blue vector',camera:'locked'}]),device:'fixture'}});});}
 terminate(){terminated++;}}
 try{globalThis.Worker=MockWorker as unknown as typeof Worker;const session=openLocalDirectorSession(['The descent begins'],()=>{},5000);
 assert.ok((await session.direction).direction);assert.equal(terminated,0);const r={engine:'type-motion',requestId:'review-a',sceneId:'s',context:{duration:1},allowedActions:{duration:[.9,1.1]}};
 assert.equal(await session.review([r]),'[]');assert.equal(await session.review([{...r,requestId:'review-b'}]),'[]');assert.equal(instances,1);assert.equal(posts,3);session.close();assert.equal(terminated,1);
 }finally{globalThis.Worker=old;}
});

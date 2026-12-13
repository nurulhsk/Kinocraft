import {test} from 'node:test';
import assert from 'node:assert/strict';
import {boundedLoad} from './boundedLoad';
test('bounded loader visits all items with at most four jobs in flight',async()=>{
 let active=0,peak=0;const done:number[]=[];
 await boundedLoad(Array.from({length:80},(_,i)=>i),4,async item=>{active++;peak=Math.max(peak,active);await Promise.resolve();done.push(item);active--;});
 assert.equal(peak,4);assert.equal(done.length,80);assert.equal(new Set(done).size,80);
});
test('first failure aborts siblings and prevents later work',async()=>{
 const started:number[]=[];
 await assert.rejects(boundedLoad([0,1,2,3,4,5],2,async(item,signal)=>{started.push(item);if(item===0){await Promise.resolve();throw Error('broken image');}await new Promise<void>((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));}),/broken image/);
 assert.deepEqual(started,[0,1]);
});
test('external cancellation stops active work and queued items',async()=>{
 const c=new AbortController();const started:number[]=[];
 await assert.rejects(boundedLoad([0,1,2,3],2,async(item,signal)=>{started.push(item);if(item===0){await Promise.resolve();c.abort(Error('cancelled'));}else await new Promise<void>((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));},c.signal),/cancelled/);
 assert.deepEqual(started,[0,1]);
});
test('already aborted signals and invalid limits start no jobs',async()=>{
 const c=new AbortController();c.abort();let count=0;const load=async()=>{count++;};
 await assert.rejects(boundedLoad([1],4,load,c.signal));await assert.rejects(boundedLoad([1],0,load));assert.equal(count,0);
});

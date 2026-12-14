import {test} from 'node:test';
import assert from 'node:assert/strict';
import {foleyPulsePeriod,waveformPreviewPath,boundedMediaTask} from './mediaSafety';
test('invalid loop speeds cannot produce a zero or nonfinite pulse period',()=>{
 for(const n of [Infinity,-Infinity,NaN,0,-1,1e20,undefined])assert.ok(foleyPulsePeriod(n)>=.44);
 assert.equal(foleyPulsePeriod(1),1.1);assert.equal(foleyPulsePeriod(2.5),.44);
});
test('malformed waveform samples produce finite bounded SVG geometry',()=>{
 const path=waveformPreviewPath([NaN,Infinity,-Infinity,5,-2,0,.5]);assert.ok(!/NaN|Infinity/.test(path));assert.equal(path.split('M').length-1,7);assert.equal(waveformPreviewPath([]),'');assert.equal(waveformPreviewPath(Array(20000).fill(.5)).split('M').length-1,480);
});
test('cancelled media preparation rejects promptly and aborts the underlying signal',async()=>{
 const parent=new AbortController();let active:AbortSignal|undefined;
 const work=boundedMediaTask(signal=>{active=signal;return new Promise<number>(()=>{});},parent.signal,10000,'timeout');
 await Promise.resolve();parent.abort(Error('cancelled'));await assert.rejects(work,/cancelled/);assert.equal(active?.aborted,true);
});
test('stalled media preparation times out; completed work succeeds',async()=>{
 await assert.rejects(boundedMediaTask(()=>new Promise(()=>{}),undefined,5,'media timeout'),/media timeout/);
 assert.equal(await boundedMediaTask(async()=>42,undefined,1000,'timeout'),42);
});
test('already cancelled media never starts',async()=>{
 const c=new AbortController();c.abort(Error('cancelled'));let started=false;await assert.rejects(boundedMediaTask(async()=>{started=true;},c.signal,100,'timeout'),/cancelled/);assert.equal(started,false);
});

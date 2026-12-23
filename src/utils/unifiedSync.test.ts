import test from 'node:test';
import assert from 'node:assert/strict';
import {UnifiedSync,loopDrift} from './unifiedSync';
test('narration freezes the clock during buffering and resumes from audio',()=>{const c=new UnifiedSync(2,0,true);assert.deepEqual(c.sample(5000,{state:'buffering',time:0}),{time:2,state:'buffering'});assert.equal(c.sample(8000,{state:'playing',time:2.1}).time,2.1);assert.equal(c.sample(9000,{state:'buffering',time:2.1}).time,2.1);assert.equal(c.sample(10000,{state:'playing',time:2.2}).time,2.2);});
test('wall clock continues after narration ends',()=>{const c=new UnifiedSync(0,0,true);assert.equal(c.sample(1000,{state:'ended',time:1}).time,1);assert.equal(c.sample(2000).time,2);});
test('failed narration cannot silently continue',()=>{const c=new UnifiedSync(0,0,true);assert.equal(c.sample(10,{state:'failed',time:0}).state,'failed');});
test('buffering times out',()=>{const c=new UnifiedSync(0,0,true);c.sample(0);assert.equal(c.sample(15000).state,'failed');});
test('30 minutes of sampled narration does not accumulate wall drift',()=>{const c=new UnifiedSync(0,0,true);let last=0;for(let i=1;i<=18000;i++){const s=c.sample(i*110,{state:'playing',time:i/10});assert.ok(s.time>=last&&Math.abs(s.time-i/10)<0.05);last=s.time;}});
test('100 independent seek sessions do not carry prior timing',()=>{for(let i=0;i<100;i++){const c=new UnifiedSync(i,1000,false);assert.equal(c.sample(1250).time,i+.25);}});
test('loop drift uses shortest path across wrap',()=>{assert.ok(Math.abs(loopDrift(9.95,.02,10)-.07)<1e-9);assert.ok(Math.abs(loopDrift(.02,9.95,10)+.07)<1e-9);});

test('invalid narration timestamps buffer rather than release the audio clock',()=>{const c=new UnifiedSync(3,0,true);assert.deepEqual(c.sample(100,{state:'playing',time:NaN}),{time:3,state:'buffering'});assert.deepEqual(c.sample(200,{state:'ended',time:Infinity}),{time:3,state:'buffering'});assert.equal(c.sample(300,{state:'playing',time:3.2}).time,3.2);});
test('clock never double counts time after a regressing or invalid wall timestamp',()=>{const c=new UnifiedSync(0,1000,false);assert.equal(c.sample(1500).time,.5);assert.equal(c.sample(1100).time,.5);assert.equal(c.sample(NaN).time,.5);assert.equal(c.sample(2000).time,1);});
test('failed transport remains failed until a new session starts',()=>{const c=new UnifiedSync(2,0,true);assert.equal(c.sample(1,{state:'failed',time:0}).state,'failed');assert.deepEqual(c.sample(1000,{state:'playing',time:4}),{time:2,state:'failed'});assert.equal(new UnifiedSync(2,1000,true).sample(1100,{state:'playing',time:2.1}).time,2.1);});
test('buffer timeout does not silently recover within a failed session',()=>{const c=new UnifiedSync(0,0,true);c.sample(0);assert.equal(c.sample(15000).state,'failed');assert.equal(c.sample(16000,{state:'playing',time:16}).state,'failed');});

test('coarse audio timestamps are interpolated, not freeze-jump',()=>{const c=new UnifiedSync(0,0,true);c.sample(0,{state:'playing',time:0});const a=c.sample(16,{state:'playing',time:0}).time;const b=c.sample(33,{state:'playing',time:0}).time;const d=c.sample(50,{state:'playing',time:0.05}).time;assert.ok(a>0&&b>a&&d>b&&d<0.08);});

import test from 'node:test';import assert from 'node:assert/strict';
import type {Scene,DetectedBeat} from '../types/studio';
import {executePulsePlan} from './pulseExecution';
import {planPulseEngineInstructions,validatePulseEnginePlan} from './pulseEngineContract';
const s=(id:string,caption:string,duration:number):Scene=>({id,title:id,caption,duration,captionWindow:{startSec:0,endSec:duration},backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements:[]});
const beat=(timeSec:number):DetectedBeat=>({timeSec,strength:.9,isPrimary:true});
test('real scene durations and measured vocal beats reach every engine instruction, never a second text estimate',()=>{
 const scenes=[s('a','A train.',1.4),s('b','The boat floats near the river bank.',6.25)];
 const actual=executePulsePlan([scenes,[],[beat(.6),beat(2),beat(6.2)],[],'16:9'],false,undefined,true);
 const expected=[{startSec:0,endSec:1.4,beatsSec:[.6]},{startSec:1.4,endSec:7.65,beatsSec:[.6,4.8]}];
 assert.equal(actual.enginePlan.decisions.length,2);
 for(const d of actual.enginePlan.decisions){
  const timing=expected[d.index];assert.equal(d.timing.startSec,timing.startSec);assert.equal(d.timing.endSec,timing.endSec);assert.deepEqual(d.timing.visualBeatsSec,timing.beatsSec);
 }
 for(const ins of actual.enginePlan.instructions)assert.deepEqual(ins.timing,expected[ins.segmentIndex],ins.id);
});
test('source timing mismatch fails closed instead of guessing a new narration clock',()=>{
 assert.throws(()=>planPulseEngineInstructions(['A boat.','A river.'],[{durationSec:2,visualBeatsSec:[]}]),/clock/i);
 assert.throws(()=>planPulseEngineInstructions(['A boat.'],[{durationSec:0,visualBeatsSec:[]}]),/clock/i);
 const p=planPulseEngineInstructions(['A boat.'],[{durationSec:2.123,visualBeatsSec:[]}]);
 assert.equal(p.decisions[0].timing.endSec,2.123);assert.deepEqual(p.decisions[0].timing.visualBeatsSec,[]);
 assert.deepEqual(validatePulseEnginePlan(p),[]);
});

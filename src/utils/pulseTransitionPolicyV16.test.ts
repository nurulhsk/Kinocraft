import test from 'node:test';
import assert from 'node:assert/strict';
import type {DetectedPause, Scene} from '../types/studio';
import {directPulseLayers} from './pulseLayerDirector';
import {directPulseScript} from './pulseSceneDirector';
import {applySemanticMotion} from './semanticObjectMotion';
import {analyzeVoiceoverToBlueprints,buildScenesFromBlueprints,detectPausesAndBeats,extractAcousticFeatures} from './voiceoverEngine';
import {getTransitionDuration} from './transitions';
const scene=(id:string,caption:string,start=.5,end=4.7):Scene=>({id,title:id,caption,captionRows:[{text:caption,startSec:start,endSec:end}],captionWindow:{startSec:start,endSec:end},duration:5,backgroundType:'solid',backgroundColor:'#123456',transition:'cut',transitionSource:'smart',elements:[]});
const before=scene('a','The farmer closes the door.',0,4.6);
const pause=(startSec:number,endSec:number):DetectedPause=>({startSec,endSec,midSec:(startSec+endSec)/2,durationMs:(endSec-startSec)*1000,depth:.9});
const quiet=[pause(4.6,5.55)];
function pcm(withGap:boolean){
 const rate=8000,samples=new Float32Array(10*rate);
 for(let i=0;i<samples.length;i++){
  const t=i/rate;
  if(withGap&&t>=4.55&&t<5.6)continue;
  samples[i]=.21*Math.sin(2*Math.PI*150*t)+.06*Math.sin(2*Math.PI*270*t);
 }
 return extractAcousticFeatures(samples,rate);
}
test('upstream directive has one honest draft boundary, no topic/callback generated effect',()=>{
 const d=directPulseScript(['A boat sails.','A dog runs.','A boat returns.']);
 assert.deepEqual(d.map(x=>x.transition),['cut','cut','cut']);
});
test('native blueprint draft does not make random slides/dips from layout or seed',()=>{
 const profile=pcm(true);
 const analysis=analyzeVoiceoverToBlueprints(profile,{transcript:'A boat sails. The farmer enters. A dog runs.',cutMode:'hybrid',minPauseMs:220,beatSensitivity:.65,visualStyle:'documentary'});
 const drafts=buildScenesFromBlueprints(analysis.segments,'documentary',5);
 assert.ok(drafts.length);
 assert.ok(drafts.every(s=>s.transition==='cut'&&s.transitionDuration===0));
});
test('actual same-world and place changes remain clean cuts even with measured pause',()=>{
 const texts=['Meanwhile, he rests under the same roof.','অন্যদিকে, একই নৌকা এগিয়ে যায়।','Elsewhere, a train arrives.','इस बीच, वह उसी कमरे में बैठता है।','She opens the door. Then she enters.'];
 for(const text of texts){
  const out=applySemanticMotion([before,scene('b',text)],{pauses:quiet});
  assert.equal(out[1].transition,'cut',text);assert.equal(getTransitionDuration(out[1]),0);
 }
});
test('only explicit multilingual elapsed time plus real measured boundary silence earns dip',()=>{
 for(const text of ['Years later, the farmer returns.','Ten years later, the farmer returns.','৩ বছর পরে, সে গ্রামে ফেরে।','कई साल बाद, वह गाँव लौटता है।']){
  const s=scene('b',text);const out=applySemanticMotion([before,s],{pauses:quiet});
  assert.equal(out[1].transition,'dip-black',text);assert.ok(getTransitionDuration(out[1])<=s.captionRows![0].startSec);
  assert.equal(out.reduce((n,s)=>n+s.duration,0),10);assert.deepEqual(out[1].captionRows,s.captionRows);
 }
});
test('cue-only gaps and measured pauses elsewhere cannot bridge speech; hypothetical/negated claims cut',()=>{
 const s=scene('b','Years later, the farmer returns.');
 for(const pauses of [undefined,[],[pause(1,1.2)],[pause(5.15,5.9)]]){
  assert.equal(applySemanticMotion([before,s],{pauses})[1].transition,'cut');
 }
 for(const text of ['Years later, the farmer does not return.','Years later, could the farmer return?']){
  assert.equal(applySemanticMotion([before,scene('b',text)],{pauses:quiet})[1].transition,'cut');
 }
});
test('actual PCM pause detector distinguishes silence from continuous signal using same cue times',()=>{
 const s=scene('b','Years later, the farmer returns.');
 const speechSignal=detectPausesAndBeats(pcm(false),200,.65).pauses;
 const pauseSignal=detectPausesAndBeats(pcm(true),200,.65).pauses;
 assert.ok(pauseSignal.some(p=>p.startSec<=5&&p.endSec>=5.25));
 assert.equal(applySemanticMotion([before,s],{pauses:speechSignal})[1].transition,'cut');
 assert.equal(applySemanticMotion([before,s],{pauses:pauseSignal})[1].transition,'dip-black');
});
test('old smart wipe resets to honest cut/zero and final pass is idempotent',()=>{
 const s={...scene('b','The farmer walks home.'),transition:'wipe' as const,transitionDuration:.6,transitionReason:'stale'};
 const once=applySemanticMotion([before,s],{pauses:quiet});
 assert.equal(once[1].transition,'cut');assert.equal(once[1].transitionDuration,0);
 assert.deepEqual(applySemanticMotion(once,{pauses:quiet}),once);
 const earned=applySemanticMotion([before,scene('b','Days later, he returns.')],{pauses:quiet});
 assert.deepEqual(applySemanticMotion(earned,{pauses:quiet}),earned);
});
test('manual bridge fields are identical through initial layer stage and final policy',()=>{
 const s={...scene('b','Years later, the farmer returns.'),transition:'slide' as const,transitionSource:'manual' as const,transitionDuration:.4,transitionReason:'user selection'};
 const drafts=directPulseLayers([before,s],[],[],[],'16:9');
 for(const k of ['transition','transitionSource','transitionDuration','transitionReason'] as const)assert.equal(drafts[1][k],s[k],k);
 const out=applySemanticMotion(drafts,{pauses:quiet});
 for(const k of ['transition','transitionSource','transitionDuration','transitionReason'] as const)assert.equal(out[1][k],s[k],k);
});

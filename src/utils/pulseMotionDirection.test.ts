import test from 'node:test';
import assert from 'node:assert/strict';
import {pulseEntranceOrder,canCarryPulseVisual,pulseMeaningTracks} from './pulseMotionDirection';
import {sampleTrack} from './motionComposer';
import type {CanvasElement} from '../types/studio';
test('reflective entrances prefer restrained zoom without pop',()=>{const order=pulseEntranceOrder('vector-icon',[20,20,40,40],'statement','quiet memory',false);assert.equal(order[0],'zoom-in');assert.ok(!order.includes('pop'));});
test('semantic direction takes precedence over reflective mood',()=>{assert.equal(pulseEntranceOrder('vector-icon',[20,20,40,40],'statement','memory grows',false)[0],'slide-up');});
test('match cut rejects non-neutral motion endpoints',()=>{const e={type:'image',label:'AssetVault · Forest',x:10,y:10,width:50,height:50,clipWindow:{start:0,end:5},exitAnimation:'none'} as CanvasElement;assert.ok(canCarryPulseVisual(e,e,5,true));assert.equal(canCarryPulseVisual({...e,motionTracks:{x:[{at:1,value:5,easing:'linear'}]}},e,5,true),false);});
test('owner verdict: meaning scale turns around and lands at rest, no velocity teleport',()=>{
 // Growth lands on the peak at rest; the old linear return then
 // shrank at full speed from the very next frame (step out of the
 // peak 253x the step into it) and cut mid-shrink at scene end.
 for(const text of ['growth expands','sales decline and shrink']){
  const t=pulseMeaningTracks(text,1,4,.55,{});
  const s=(p:number)=>sampleTrack(t.scale,p,1);
  const peak=text.includes('growth')?1.035:.965;
  assert.equal(s(.85),peak,'peak value and timing unchanged');
  assert.equal(s(1),1,'lands back at neutral scale');
  const frame=1/240; // one 60fps frame of a 4s scene, normalized
  const intoPeak=Math.abs(s(.85)-s(.85-frame));
  const outOfPeak=Math.abs(s(.85+frame)-s(.85));
  const lastStep=Math.abs(s(1)-s(1-frame));
  const meanReturnStep=Math.abs(peak-1)/(.15/frame);
  assert.ok(outOfPeak<meanReturnStep*.35,`departs peak gently: ${outOfPeak} vs mean ${meanReturnStep}`);
  assert.ok(lastStep<meanReturnStep*.35,`lands gently: ${lastStep} vs mean ${meanReturnStep}`);
  assert.ok(intoPeak<meanReturnStep*.35,'growth still lands at rest');
 }
 // Guards unchanged: crowded, short, existing scale, neutral text.
 assert.deepEqual(pulseMeaningTracks('growth',2,4,.55,{}),{});
 assert.deepEqual(pulseMeaningTracks('growth',1,1,.55,{}),{});
 assert.deepEqual(pulseMeaningTracks('a quiet village',1,4,.55,{}),{});
 const existing={scale:[{at:0,value:1,easing:'linear' as const}]};
 assert.equal(pulseMeaningTracks('growth',1,4,.55,existing),existing);
});

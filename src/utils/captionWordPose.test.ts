import {test} from 'node:test';
import assert from 'node:assert/strict';
import {captionWordColor,captionWordPose as pose,pillColorWithAlpha} from './captionWordPose';
test('emphasis reserves constant space as the spoken word changes',()=>{
 for(const animation of ['pop-scale','bounce-lift','glow-pulse'] as const){
  assert.equal(pose(animation,2,1).reserveScale,true);
  assert.equal(pose(animation,2,2).reserveScale,true);
  assert.equal(pose(animation,2,3).reserveScale,true);
  assert.ok(pose(animation,2,2).scale>1);
 }
});
test('progressive reveal hides future words but retains pose slots',()=>{
 assert.equal(pose('type-reveal',3,2).visible,false);
 assert.equal(pose('type-reveal',2,2).visible,true);
 assert.equal(pose('type-reveal',1,2).visible,true);
});
test('active emphasis and opacity stay consistent across supported styles',()=>{
 for(const animation of ['pop-scale','karaoke-pill','bounce-lift','glow-pulse','type-reveal','fade-smooth'] as const){
  const active=pose(animation,2,2);assert.equal(active.active,true);assert.equal(active.opacity,1);assert.equal(active.visible,true);
  assert.ok(pose(animation,3,2).opacity<1);
 }
 assert.equal(pose('bounce-lift',2,2).lift,-4);
 assert.equal(pose('bounce-lift',2,3).lift,0);
});
test('timed pose rises and settles without a one-frame jump at 60fps',()=>{
 const timing=(t:number)=>({localTimeSec:t,startSec:1,endSec:1.4});
 // Before the word: future pose. Mid-word: full emphasis. Long after: past pose.
 assert.equal(pose('pop-scale',2,1,timing(.9)).scale,1);
 assert.equal(pose('pop-scale',2,1,timing(.9)).opacity,.78);
 assert.ok(Math.abs(pose('pop-scale',2,2,timing(1.2)).scale-1.1)<1e-9);
 assert.equal(pose('pop-scale',2,3,timing(1.8)).scale,1);
 assert.equal(pose('pop-scale',2,3,timing(1.8)).opacity,1);
 // Continuity at the spoken boundaries and bounded per-frame step:
 // the old discrete pose jumped the full 0.10 scale in one frame.
 let prev=pose('pop-scale',2,2,timing(.8)).scale,maxStep=0;
 for(let t=.8;t<=1.8;t+=1/60){
  const s=pose('pop-scale',2,2,timing(t)).scale;
  maxStep=Math.max(maxStep,Math.abs(s-prev));prev=s;
 }
 assert.ok(maxStep<.025,`max 60fps scale step ${maxStep}`);
 assert.ok(Math.abs(pose('bounce-lift',2,2,timing(1)).lift)<1e-9);
 assert.ok(Math.abs(pose('bounce-lift',2,2,timing(1.2)).lift+4)<1e-9);
});
test('timed type-reveal fades in and short words stay continuous',()=>{
 const timing=(t:number)=>({localTimeSec:t,startSec:1,endSec:1.05});
 assert.equal(pose('type-reveal',2,1,timing(.99)).visible,false);
 const just=pose('type-reveal',2,2,timing(1.01));
 assert.equal(just.visible,true);assert.ok(just.opacity>0&&just.opacity<.2);
 // A 50ms word never reaches full emphasis, but its pose is still
 // continuous across its end instead of snapping back.
 const atEnd=pose('pop-scale',2,2,timing(1.05)).scale;
 const after=pose('pop-scale',2,3,timing(1.05+1/60)).scale;
 assert.ok(atEnd>1&&atEnd<1.1);
 assert.ok(Math.abs(after-atEnd)<.025);
 // Invalid timing falls back to the discrete pose.
 assert.equal(pose('pop-scale',2,2,{localTimeSec:NaN,startSec:1,endSec:1.4}).scale,1.1);
});
test('pill alpha rides the emphasis curve instead of popping in one frame',()=>{
 const timing=(t:number)=>({localTimeSec:t,startSec:1,endSec:1.4});
 // Discrete fallback unchanged: full pill only on the active word.
 assert.equal(pose('karaoke-pill',2,2).pillAlpha,1);
 assert.equal(pose('karaoke-pill',2,3).pillAlpha,0);
 // Timed: no pill before the word, full mid-word, settled away after.
 assert.equal(pose('karaoke-pill',2,1,timing(.9)).pillAlpha,0);
 assert.ok(Math.abs(pose('karaoke-pill',2,2,timing(1.2)).pillAlpha-1)<1e-9);
 assert.equal(pose('karaoke-pill',2,3,timing(1.8)).pillAlpha,0);
 // Just after the word ends the pill is still partly there and fading,
 // not switched off at the boundary; per-frame step stays bounded.
 const justAfter=pose('karaoke-pill',2,3,timing(1.4+1/60)).pillAlpha;
 assert.ok(justAfter>.9&&justAfter<1,`pill just after end ${justAfter}`);
 let prev=pose('karaoke-pill',2,2,timing(.8)).pillAlpha,maxStep=0;
 for(let t=.8;t<=1.8;t+=1/60){
  const a=pose('karaoke-pill',2,2,timing(t)).pillAlpha;
  maxStep=Math.max(maxStep,Math.abs(a-prev));prev=a;
 }
 assert.ok(maxStep<.25,`max 60fps pill step ${maxStep}`);
 // Adjacent gapless words crossfade: neither pill is at full strength
 // at the shared boundary, and their combined strength never pops.
 const boundaryPrev=pose('karaoke-pill',1,2,{localTimeSec:1.4,startSec:1,endSec:1.4}).pillAlpha;
 const boundaryNext=pose('karaoke-pill',2,2,{localTimeSec:1.4,startSec:1.4,endSec:1.8}).pillAlpha;
 assert.ok(boundaryPrev>0&&boundaryNext===0);
});
test('pill colour alpha scales hex and rgba, leaves exotic colours alone',()=>{
 assert.equal(pillColorWithAlpha('#FF5722',.5),'rgba(255, 87, 34, 0.5)');
 assert.equal(pillColorWithAlpha('#f00',1),'rgba(255, 0, 0, 1)');
 assert.equal(pillColorWithAlpha('rgba(56,189,248,0.18)',.5),'rgba(56, 189, 248, 0.09)');
 assert.equal(pillColorWithAlpha('rgb(10, 20, 30)',0),'rgba(10, 20, 30, 0)');
 assert.equal(pillColorWithAlpha('rebeccapurple',.5),'rebeccapurple');
 assert.equal(pillColorWithAlpha('#FF5722',2),'rgba(255, 87, 34, 1)');
});
test('active word colour blends on emphasis instead of switching in one frame',()=>{
 // Endpoints are the exact configured colours; midpoint is halfway.
 assert.equal(captionWordColor('#FFFFFF','#FFB703',0),'#FFFFFF');
 assert.equal(captionWordColor('#FFFFFF','#FFB703',1),'#FFB703');
 assert.equal(captionWordColor('#000000','#FFFFFF',.5),'rgba(128, 128, 128, 1)');
 assert.equal(captionWordColor('rgba(0, 0, 0, 0)','#FFFFFF',.5),'rgba(128, 128, 128, 0.5)');
 assert.equal(captionWordColor('#f00','rgb(0, 0, 255)',.25),'rgba(191, 0, 64, 1)');
 // Exotic colours are not recoloured; they switch at half emphasis,
 // identically wherever this helper is called.
 assert.equal(captionWordColor('rebeccapurple','#FFFFFF',.49),'rebeccapurple');
 assert.equal(captionWordColor('rebeccapurple','#FFFFFF',.5),'#FFFFFF');
 // Driven by the timed pose, no 60fps frame carries the whole colour
 // change: the old export jumped white -> amber in one frame.
 const timing=(t:number)=>({localTimeSec:t,startSec:1,endSec:1.4});
 const red=(t:number)=>{const c=captionWordColor('#000000','#FF0000',pose('pop-scale',2,2,timing(t)).emphasis);return c.startsWith('#')?parseInt(c.slice(1,3),16):parseInt(c.match(/\d+/)![0],10);};
 let prev=red(.8),maxStep=0;
 for(let t=.8;t<=1.8;t+=1/60){const r=red(t);maxStep=Math.max(maxStep,Math.abs(r-prev));prev=r;}
 assert.ok(maxStep<64,`max 60fps colour step ${maxStep}`);
 assert.equal(red(1.2),255);
 assert.equal(red(1.8),0);
});

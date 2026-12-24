import test from 'node:test';import assert from 'node:assert/strict';import {normalizeTracks,sampleTrack,motionPose,putKey,removeKey,easingProgress,emphasisTracks} from './motionComposer';import type {CanvasElement} from '../types/studio';
const keys=[{at:0,value:10,easing:'linear' as const},{at:1,value:30,easing:'linear' as const}];
test('linear interpolation and endpoint hold',()=>{assert.equal(sampleTrack(keys,.25,0),15);assert.equal(sampleTrack(keys,-1,0),10);assert.equal(sampleTrack(keys,2,0),30);});
test('hold switches exactly at next key',()=>{const k=[{...keys[0],easing:'hold' as const},keys[1]];assert.equal(sampleTrack(k,.99,0),10);assert.equal(sampleTrack(k,1,0),30);});
test('easing applies per segment',()=>{assert.ok(Math.abs(sampleTrack([{...keys[0],easing:'ease-in'},keys[1]],.5,0)-(10+20*((1-Math.cos(Math.PI*Math.pow(.5,1.35)))/2)))<1e-9);assert.ok(Math.abs(sampleTrack([{...keys[0],easing:'ease-out'},keys[1]],.5,0)-(10+20*0.7))<1e-9);});
test('ease-in/out/smooth peak velocity stays in the sine family',()=>{
 // Quadratic ease-in/out peaked at 2x average velocity: ease-out
 // lurched on frame one, ease-in cut to a stop at full speed.
 // Sine peaks ~1.57x, smoothstep 1.5x. Ease-in is the warped
 // raised cosine (peak ~1.79x mid-segment) so it lands at
 // rest instead of cutting to a stop at full speed.
 for(const e of ['ease-in','ease-out','smooth'] as const){
  let peak=0;for(let f=0;f<240;f++){const v=(easingProgress(e,(f+1)/240)-easingProgress(e,f/240))*240;peak=Math.max(peak,v);}
  assert.ok(peak<(e==='ease-in'?1.85:e==='ease-out'?1.7:1.65),`${e} peak velocity ${peak}`);
  assert.equal(easingProgress(e,0),0);assert.equal(easingProgress(e,1),1);}
 assert.ok(easingProgress('ease-in',.5)<.5&&easingProgress('ease-out',.5)>.5);
 // Ease-in lands at rest: last 60fps frame of a 0.55s segment
 // carries <1% of travel (plain sine-in carried 4.76%).
 assert.ok(1-easingProgress('ease-in',1-1/33)<.01,'ease-in lands at rest');
 assert.ok(easingProgress('ease-in',1/33)<.01,'ease-in departs from rest');
 assert.ok(easingProgress('ease-out',.25)<.4,'no first-quarter lurch (quadratic was .438)');
 // Ease-out departs gently: plain sine-out velocity was
 // maximal at the segment start, so a key after a flat hold
 // teleported a visible layer to full speed (4.76% of travel
 // in the first 60fps frame of a 0.55s segment). Quintic
 // first frame ~2.1%, midpoint character 0.70 kept.
 assert.ok(easingProgress('ease-out',1/33)<.025,'ease-out departs gently, no velocity teleport');
 assert.ok(1-easingProgress('ease-out',1-1/33)<.01,'ease-out lands at rest');
});
test('invalid keys, limits, duplicates and sorting',()=>{assert.deepEqual(normalizeTracks({opacity:[{at:2,value:10},{at:0,value:-1},{at:0,value:.4},{at:NaN,value:1}]}),{opacity:[{at:0,value:.4,easing:'linear'},{at:1,value:1,easing:'linear'}]});});
test('independent tracks and normalized duration',()=>{const el={x:10,y:20,opacity:1,rotation:5,motionTracks:{x:keys}} as CanvasElement;assert.deepEqual(motionPose(el,2,4),{x:20,y:20,opacity:1,rotation:5,scale:1});assert.deepEqual(motionPose(el,1,2),motionPose(el,2,4));});
test('legacy pose identity',()=>{const el={x:2,y:3,opacity:.8} as CanvasElement;assert.deepEqual(motionPose(el,1,2),{x:2,y:3,rotation:0,opacity:.8,scale:1});});
test('editing immutable, replacement and deletion',()=>{const a={x:keys};const b=putKey(a,'x',{at:0,value:50,easing:'smooth'});assert.equal(a.x[0].value,10);assert.equal(b.x?.[0].value,50);assert.equal(removeKey(b,'x',0).x?.length,1);});
test('JSON preset roundtrip',()=>{const tracks={x:keys};assert.deepEqual(normalizeTracks(JSON.parse(JSON.stringify(tracks))),tracks);});

test('shared engine sampling preserves reverse seeking and overshoot',()=>{
 const track=[{at:0,value:10,easing:'ease-out' as const},{at:1,value:30,easing:'linear' as const}];
 const first=sampleTrack(track,.25,0);
 assert.ok(Math.abs(first-(10+20*0.30390625))<1e-9);
 assert.equal(sampleTrack(track,1,0),30);
 assert.equal(sampleTrack(track,.25,0),first);
 const overshoot=[{at:0,value:0,easing:'bezier' as const,curve:[.25,2,.6,2] as [number,number,number,number]},{at:1,value:10,easing:'linear' as const}];
 assert.ok(sampleTrack(overshoot,.65,0)>10);
});
test('spring is released from rest: bounded peak, soft overshoot, exact landing',()=>{
 // Old form 1-exp(-7t)cos(12t) started at 7x average velocity,
 // peaked 8.9x, travelled 117% in the first quarter, overshot 19%.
 let peak=0;for(let f=0;f<600;f++){const v=Math.abs((easingProgress('spring',(f+1)/600)-easingProgress('spring',f/600))*600);peak=Math.max(peak,v);}
 assert.ok(peak<3.1,`spring peak velocity ${peak}`);
 assert.ok(easingProgress('spring',.25)<.65,'no first-quarter teleport');
 const max=Math.max(...Array.from({length:601},(_,i)=>easingProgress('spring',i/600)));
 assert.ok(max>1.04&&max<1.07,`spring overshoot ${max}`);
 assert.equal(easingProgress('spring',0),0);assert.equal(easingProgress('spring',1),1);
 assert.ok(Math.abs(easingProgress('spring',.95)-1)<.012,'settled by 95%');
});
test('emphasis attack rises from rest and peaks exactly on the cue',()=>{
 // The attack used to be 'ease-out' after a flat hold: scale
 // velocity jumped from 0 to maximum in one frame, 14.5% of the
 // whole emphasis in the first 60fps frame (strength .085).
 const dur=4,cue=2,strength=.085,attack=.18;
 const t=emphasisTracks({},cue,dur,strength);
 const s=(sec:number)=>sampleTrack(t.scale,sec/dur,1);
 assert.equal(s(cue-attack),1);
 assert.equal(s(cue-attack-1/60),1,'flat before the attack');
 const firstStep=s(cue-attack+1/60)-s(cue-attack);
 assert.ok(firstStep<strength*.04,`first attack frame step ${firstStep} (ease-out was ${strength*.145})`);
 assert.ok(Math.abs(s(cue)-(1+strength))<1e-9,'peak exactly on cue');
 // Zero slope at the peak: frame steps either side are small.
 assert.ok(s(cue)-s(cue-1/60)<strength*.04,'arrives settled');
 assert.ok(Math.abs(s(cue+1/60)-s(cue))<strength*.04,'leaves settled');
 // Monotone rise, bounded peak velocity, exact return to 1.
 let prev=1,peakStep=0;
 for(let sec=cue-attack;sec<cue;sec+=1/60){const v=s(sec+1/60);assert.ok(v>=prev-1e-12,'monotone');peakStep=Math.max(peakStep,v-prev);prev=v;}
 assert.ok(peakStep<1.6*(strength/attack)/60,`peak frame step ${peakStep}`);
 assert.equal(s(cue+.38),1);assert.equal(s(dur),1);
});

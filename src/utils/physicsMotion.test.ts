import test from 'node:test';import assert from 'node:assert/strict';import {physicsOffset,DEFAULT_PHYSICS,PHYSICS_MODES,normalizePhysics} from './physicsMotion';import {motionPose} from './motionComposer';import type {CanvasElement} from '../types/studio';
test('disabled, frozen and invalid physics produce zero offset',()=>{for(const p of [undefined,{mode:'bad'},{...DEFAULT_PHYSICS,speed:0}])assert.deepEqual(physicsOffset(p,3),{x:0,y:0,rotation:0});});
test('all six modes are deterministic, finite, begin at base pose and move',()=>{for(const mode of PHYSICS_MODES){const p={...DEFAULT_PHYSICS,mode};assert.deepEqual(physicsOffset(p,0),{x:0,y:0,rotation:0});const a=physicsOffset(p,.17);assert.deepEqual(a,physicsOffset(p,.17));assert.ok(Object.values(a).every(Number.isFinite));assert.ok(Object.values(a).some(v=>Math.abs(v)>0));}});
test('bounce is continuous at impact and settles',()=>{const p=DEFAULT_PHYSICS;assert.equal(physicsOffset(p,1).y,15);assert.ok(Math.abs(physicsOffset(p,1.000001).y-15)<.001);assert.ok(physicsOffset(p,1.5).y<15);assert.equal(physicsOffset(p,100).y,15);});
test('zero restitution stops at first impact',()=>assert.equal(physicsOffset({...DEFAULT_PHYSICS,restitution:0},2).y,15));
test('normalization clamps invalid input',()=>{const p=normalizePhysics({...DEFAULT_PHYSICS,speed:99,amplitude:-1,damping:NaN})!;assert.equal(p.speed,4);assert.equal(p.amplitude,0);assert.equal(p.damping,.3);});
test('physics adds to animated pose without changing base properties',()=>{const el={x:20,y:30,opacity:1,physicsMotion:{...DEFAULT_PHYSICS,mode:'gravity'},motionTracks:{x:[{at:0,value:10,easing:'linear'},{at:1,value:30,easing:'linear'}]}} as CanvasElement;const p=motionPose(el,.5,1);assert.equal(p.x,20);assert.equal(p.y,33.75);assert.equal(el.y,30);});
test('physics starts at the layer entrance delay, not clip zero',()=>{
 // A relation cued at 2s must be seen to fall/bounce/spring from its
 // base pose; before the fix gravity had fully landed (y=amplitude)
 // and bounce was mid-rebound at the cue instant.
 for(const mode of PHYSICS_MODES){
  const base={x:20,y:30,opacity:1,physicsMotion:{...DEFAULT_PHYSICS,mode}} as CanvasElement;
  const delayed={...base,delay:2} as CanvasElement;
  assert.deepEqual(motionPose(delayed,1.5,5),motionPose(base,0,5),`${mode} rests before its cue`);
  assert.deepEqual(motionPose(delayed,2,5),motionPose(base,0,5),`${mode} starts from base pose on its cue`);
  const a=motionPose(delayed,2.37,5),b=motionPose(base,.37,5);for(const k of ['x','y','rotation'] as const)assert.ok(Math.abs(a[k]-b[k])<1e-9,`${mode} then runs on elapsed time`);
 }
 const gravity={x:0,y:0,opacity:1,delay:2,physicsMotion:{...DEFAULT_PHYSICS,mode:'gravity',amplitude:10,speed:.55}} as CanvasElement;
 assert.equal(motionPose(gravity,2,5).y,0);
 assert.ok(motionPose(gravity,2.5,5).y>0&&motionPose(gravity,2.5,5).y<10,'fall is visible after the cue, not pre-landed');
 // Invalid delays behave as no delay.
 const bad={...gravity,delay:NaN} as CanvasElement;
 assert.equal(motionPose(bad,.5,5).y,motionPose({...gravity,delay:0} as CanvasElement,.5,5).y);
});
test('spring releases from rest, overshoot is bounded, and it settles',()=>{
 // Directed celebration cast: amplitude 4, speed .9, damping .35.
 // Old formula jump-started at 3.8%/s and peaked at 6.40 (60% over).
 const p={...DEFAULT_PHYSICS,mode:'spring' as const,amplitude:4,speed:.9,damping:.35};
 const v0=(physicsOffset(p,1/60000).y-physicsOffset(p,0).y)*60000;
 assert.ok(Math.abs(v0)<.05,`zero initial velocity, got ${v0}`);
 let peak=0;for(let t=0;t<4;t+=1/600)peak=Math.max(peak,physicsOffset(p,t).y);
 assert.ok(peak>4&&peak<4.8,`bounded overshoot, peak ${peak}`);
 assert.ok(Math.abs(physicsOffset(p,10).y-4)<.01,'settles at rest offset');
 // Damping 0 must still settle, not oscillate forever.
 const undamped={...p,damping:0};
 assert.ok(Math.abs(physicsOffset(undamped,10).y-4)<.01);
 let peak0=0;for(let t=0;t<4;t+=1/600)peak0=Math.max(peak0,physicsOffset(undamped,t).y);
 assert.ok(peak0<5,`damping 0 overshoot bounded, peak ${peak0}`);
});
test('gravity lands with one settle rebound instead of a dead stop',()=>{
 // Directed fall cast: amplitude 10, speed .55, restitution .3.
 const p={...DEFAULT_PHYSICS,mode:'gravity' as const,amplitude:10,speed:.55,restitution:.3};
 const impact=1/.55;
 assert.equal(physicsOffset(p,impact).y,10);
 // Mid-rebound it has lifted off the floor by a*r^2 = 0.9.
 const mid=impact+(.3/.55);
 assert.ok(Math.abs(physicsOffset(p,mid).y-9.1)<.01,`settle rebound, got ${physicsOffset(p,mid).y}`);
 assert.equal(physicsOffset(p,impact+2).y,10,'rests after settling');
 // Restitution 0 keeps the dead stop; fall phase is unchanged.
 assert.equal(physicsOffset({...p,restitution:0},impact+.2).y,10);
 assert.equal(physicsOffset(p,impact/2).y,2.5);
});
test('pendulum and orbit spin up from rest instead of jump-starting at full speed',()=>{
 // Directed casts from motionDirector. Before the fix both started
 // at the centre at maximum velocity: pendulum 10.1%/s, orbit
 // 14.1%/s, in the first frame after their cue.
 const casts=[
  {...DEFAULT_PHYSICS,mode:'pendulum' as const,amplitude:7,speed:.6,damping:.25,angle:22},
  {...DEFAULT_PHYSICS,mode:'orbit' as const,amplitude:5,speed:.45,damping:.3,angle:0},
 ];
 for(const p of casts){
  const v0=(physicsOffset(p,1/60000).x-physicsOffset(p,0).x)*60000;
  assert.ok(Math.abs(v0)<.05,`${p.mode} zero initial velocity, got ${v0}`);
  // First 60fps frame step is a small fraction of the peak step.
  let peakStep=0;for(let t=0;t<4;t+=1/60)peakStep=Math.max(peakStep,Math.abs(physicsOffset(p,t+1/60).x-physicsOffset(p,t).x));
  const firstStep=Math.abs(physicsOffset(p,1/60).x-physicsOffset(p,0).x);
  assert.ok(firstStep<peakStep*.2,`${p.mode} first step ${firstStep} vs peak ${peakStep}`);
  assert.deepEqual(physicsOffset(p,0),{x:0,y:0,rotation:0});
 }
 // After half a period the envelope is 1 and the old motion runs
 // untouched: orbit reaches its full circle, pendulum its decay.
 const orbit=casts[1];
 assert.ok(Math.abs(physicsOffset(orbit,.5/.45).y-10)<1e-9,'orbit top at half period');
 assert.ok(Math.abs(physicsOffset(orbit,.75/.45).x+5)<1e-9,'orbit full radius after spin-up');
 const pend=casts[0];
 const theta=22*Math.PI/180*Math.sin(2*Math.PI*.75)*Math.exp(-.25*.75);
 assert.ok(Math.abs(physicsOffset(pend,.75/.6).x-7*Math.sin(theta))<1e-9,'pendulum decay unchanged after spin-up');
 // Shake keeps its abrupt start: a tremble/quake is sudden by meaning.
 const shake={...DEFAULT_PHYSICS,mode:'oscillate' as const,amplitude:2.2,speed:1.6,damping:.5};
 assert.ok(Math.abs(physicsOffset(shake,1/60).x)>.3,'oscillate still strikes immediately');
});

/** Stateless, clip-relative 2D motion. Values are stage percentages, seconds and degrees. */
export type PhysicsMode = 'gravity'|'bounce'|'spring'|'pendulum'|'orbit'|'oscillate';
export interface PhysicsSettings { mode:PhysicsMode; amplitude:number; speed:number; damping:number; restitution:number; angle:number; }
export const PHYSICS_MODES:PhysicsMode[]=['gravity','bounce','spring','pendulum','orbit','oscillate'];
export const DEFAULT_PHYSICS:PhysicsSettings={mode:'bounce',amplitude:15,speed:1,damping:.3,restitution:.65,angle:30};
const bounded=(v:unknown,d:number,a:number,b:number)=>typeof v==='number'&&Number.isFinite(v)?Math.max(a,Math.min(b,v)):d;
// Smoothstep envelope over the first half period (scaled time, period
// 1): zero slope at t=0, exactly 1 from t=.5 on.
const spinUp=(t:number)=>{const u=Math.min(1,t/.5);return u*u*(3-2*u);};
export function normalizePhysics(raw:unknown):PhysicsSettings|undefined {
 if(!raw||typeof raw!=='object')return; const p=raw as Partial<PhysicsSettings>;
 if(!p.mode||!PHYSICS_MODES.includes(p.mode))return;
 return {mode:p.mode,amplitude:bounded(p.amplitude,15,0,50),speed:bounded(p.speed,1,0,4),damping:bounded(p.damping,.3,0,2),restitution:bounded(p.restitution,.65,0,.9),angle:bounded(p.angle,30,0,90)};
}
export function physicsOffset(raw:unknown,time:number){
 const p=normalizePhysics(raw);const zero={x:0,y:0,rotation:0};if(!p||!p.speed||!p.amplitude)return zero;
 const t=Math.max(0,Number.isFinite(time)?time:0)*p.speed,a=p.amplitude, w=2*Math.PI;
 switch(p.mode){
 case 'gravity':{
  // Fall phase unchanged; impact no longer dead-stops at full speed.
  // One small settle rebound from restitution (height a*r^2, the same
  // ballistic arc bounce uses), then rest — a dropped object lands,
  // it does not freeze mid-velocity. Restitution 0 keeps the old
  // dead stop for a crash that should stay down.
  if(t<=1)return {...zero,y:a*t*t};
  const r=p.restitution,span=2*r,remaining=t-1;
  if(r>0&&remaining<=span){const u=remaining/span;return {...zero,y:a-4*a*r*r*u*(1-u)};}
  return {...zero,y:a};
 }
 case 'bounce':{if(t<=1)return {...zero,y:a*t*t};let remaining=t-1;let r=p.restitution;for(let i=0;i<80&&r>1e-5;i++){const span=2*r;if(remaining<=span){const u=remaining/span;return {...zero,y:a-4*a*r*r*u*(1-u)};}remaining-=span;r*=p.restitution;}return {...zero,y:a};}
 case 'spring':{
  // True damped spring released from rest (zero initial velocity),
  // the same family MotionComposer/layer springs use. The old
  // 1-exp(-3dt)cos(wt) jump-started at 3*damping*a velocity and the
  // directed celebration cast (damping .35) overshot 60% past its
  // rest offset. Damping maps to a bounded damping ratio so even
  // damping 0 settles instead of oscillating forever.
  const zeta=Math.max(.45,Math.min(.95,.45+.35*p.damping));
  const wd=w*Math.sqrt(1-zeta*zeta);
  return {...zero,y:a*(1-Math.exp(-zeta*w*t)*(Math.cos(wd*t)+(zeta*w/wd)*Math.sin(wd*t)))};
 }
 case 'pendulum':{
  // Spin up over the first half period. sin(wt) alone starts at the
  // centre at full speed — the directed swing cast (amplitude 7,
  // speed .6, angle 22) lurched from rest to 10.1%/s in one frame at
  // its cue. The smoothstep envelope keeps peak velocity at the
  // steady-state value and is exactly 1 after half a period, so the
  // decaying swing itself is unchanged.
  const theta=p.angle*Math.PI/180*Math.sin(w*t)*Math.exp(-p.damping*t)*spinUp(t);
  return {x:a*Math.sin(theta),y:a*(1-Math.cos(theta)),rotation:theta===0?0:-theta*180/Math.PI};
 }
 case 'orbit':{
  // Same spin-up: the directed orbit cast (amplitude 5, speed .45)
  // jump-started sideways at 14.1%/s. Scaling both axes spirals the
  // object out from its centre onto the orbit, then the old circle
  // runs untouched.
  const s=spinUp(t);return {x:a*Math.sin(w*t)*s,y:a*(1-Math.cos(w*t))*s,rotation:0};
 }
 case 'oscillate':return {...zero,x:a*Math.sin(w*t)*Math.exp(-p.damping*t)};
 }
}

/** Stateless, clip-relative 2D motion. Values are stage percentages, seconds and degrees. */
export type PhysicsMode = 'gravity'|'bounce'|'spring'|'pendulum'|'orbit'|'oscillate';
export interface PhysicsSettings { mode:PhysicsMode; amplitude:number; speed:number; damping:number; restitution:number; angle:number; }
export const PHYSICS_MODES:PhysicsMode[]=['gravity','bounce','spring','pendulum','orbit','oscillate'];
export const DEFAULT_PHYSICS:PhysicsSettings={mode:'bounce',amplitude:15,speed:1,damping:.3,restitution:.65,angle:30};
const bounded=(v:unknown,d:number,a:number,b:number)=>typeof v==='number'&&Number.isFinite(v)?Math.max(a,Math.min(b,v)):d;
export function normalizePhysics(raw:unknown):PhysicsSettings|undefined {
 if(!raw||typeof raw!=='object')return; const p=raw as Partial<PhysicsSettings>;
 if(!p.mode||!PHYSICS_MODES.includes(p.mode))return;
 return {mode:p.mode,amplitude:bounded(p.amplitude,15,0,50),speed:bounded(p.speed,1,0,4),damping:bounded(p.damping,.3,0,2),restitution:bounded(p.restitution,.65,0,.9),angle:bounded(p.angle,30,0,90)};
}
export function physicsOffset(raw:unknown,time:number){
 const p=normalizePhysics(raw);const zero={x:0,y:0,rotation:0};if(!p||!p.speed||!p.amplitude)return zero;
 const t=Math.max(0,Number.isFinite(time)?time:0)*p.speed,a=p.amplitude, w=2*Math.PI;
 switch(p.mode){
 case 'gravity':return {...zero,y:a*Math.min(1,t*t)};
 case 'bounce':{if(t<=1)return {...zero,y:a*t*t};let remaining=t-1;let r=p.restitution;for(let i=0;i<80&&r>1e-5;i++){const span=2*r;if(remaining<=span){const u=remaining/span;return {...zero,y:a-4*a*r*r*u*(1-u)};}remaining-=span;r*=p.restitution;}return {...zero,y:a};}
 case 'spring':return {...zero,y:a*(1-Math.exp(-p.damping*t*3)*Math.cos(w*t))};
 case 'pendulum':{const theta=p.angle*Math.PI/180*Math.sin(w*t)*Math.exp(-p.damping*t);return {x:a*Math.sin(theta),y:a*(1-Math.cos(theta)),rotation:theta===0?0:-theta*180/Math.PI};}
 case 'orbit':return {x:a*Math.sin(w*t),y:a*(1-Math.cos(w*t)),rotation:0};
 case 'oscillate':return {...zero,x:a*Math.sin(w*t)*Math.exp(-p.damping*t)};
 }
}

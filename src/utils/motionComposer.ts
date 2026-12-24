import {physicsOffset} from './physicsMotion';
import type { CanvasElement } from '../types/studio';
export const MOTION_PROPERTIES = ['x','y','scale','rotation','opacity'] as const;
export type MotionProperty = typeof MOTION_PROPERTIES[number];
export type KeyEasing = 'linear'|'smooth'|'ease-in'|'ease-out'|'hold'|'bezier'|'spring';
export interface MotionKey { at:number; value:number; easing:KeyEasing; curve?:BezierCurve }
export type MotionTracks = Partial<Record<MotionProperty,MotionKey[]>>;
export const KEY_EASINGS:KeyEasing[]=['linear','smooth','ease-in','ease-out','hold','bezier','spring'];
export const MOTION_LIMITS:Record<MotionProperty,[number,number]>={x:[-200,200],y:[-200,200],scale:[0.01,8],rotation:[-3600,3600],opacity:[0,1]};
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
// Pure easing functions: no ticker, DOM mutation or wall-clock dependency.
// Ease-in/out are sine, same family as layer entrances, bridge
// transitions and the camera: the old quadratic (power1) curves
// peaked at 2x average velocity — ease-out lurched on its first
// frame (43.8% of travel in the first quarter), ease-in was still
// accelerating at 2x when it cut to a stop. Sine peaks at ~1.57x
// (38.3% first quarter) and keeps the character. 'smooth' stays
// smoothstep (peak 1.5x); bezier keeps deliberate shapes.
// Spring is a true damped spring released from rest (zero
// initial velocity): the old 1-exp(-7t)cos(12t) form started
// at 7x average velocity, peaked at 8.9x, travelled 117% in
// the first quarter and overshot 19% — a teleport, not a
// spring. Damping ratio 0.65 with decay 4 overshoots ~5.7%,
// peaks ~2.9x and is settled by the segment end; the linear
// term lands it exactly on 1.
// Ease-in segment curve: back-loaded (33% by midpoint) but lands
// at rest. Plain sine-in velocity is maximal at the segment end
// (1.57x mean; 4.76% of travel in the last 60fps frame of a
// 0.55s segment), so a key followed by a hold/flat segment cut
// to a stop at full speed. The t^1.35-warped raised cosine
// peaks ~1.79x mid-segment and lands with ~0.41% last-frame
// travel — same curve as timeline's entrance ease-in.
const sineIn=(t:number)=>(1-Math.cos(Math.PI*Math.pow(t,1.35)))/2;
// Ease-out segment curve: front-loaded (70% by midpoint) but
// departs gently. Plain sine-out velocity is maximal at the
// segment start (1.57x mean; 4.76% of travel in the first
// 60fps frame of a 0.55s segment), so a key after a flat hold
// teleported a visible layer to full speed in one frame. The
// quintic departs at 0.6x, peaks ~1.65x early, lands at rest
// with ~2.1% first-frame travel — same curve as timeline's
// entrance ease-out.
const sineOut=(t:number)=>t<=0?0:t>=1?1:t*(0.6+t*(3.4+t*(-3.8+0.8*t*t)));
const springSettle=(t:number)=>1-Math.exp(-4*t)*(Math.cos(4.676*t)+0.8554*Math.sin(4.676*t))-0.01624*t;
export type BezierCurve = [number,number,number,number];
export const DEFAULT_CURVE:BezierCurve=[.25,.1,.25,1];
export function normalizeCurve(raw:unknown):BezierCurve {
 if(!Array.isArray(raw)||raw.length!==4||!raw.every(v=>typeof v==='number'&&Number.isFinite(v)))return [...DEFAULT_CURVE];
 return [clamp(raw[0],0,1),clamp(raw[1],-2,3),clamp(raw[2],0,1),clamp(raw[3],-2,3)];
}
// Exact-value memo: preview replays/scrubs revisit the same (easing,t,curve)
// samples every loop, and bezier solving is the priciest per-frame math here.
// Keys use the exact t, so cached results are bit-identical to recomputing.
const easingCache=new Map<string,number>();
export function easingProgress(easing:KeyEasing,t:number,curve?:BezierCurve):number {
 t=clamp(t,0,1);if(t===0||t===1)return t;
 if(easing==='linear')return t;
 const key=curve?`${easing}|${t}|${curve[0]},${curve[1]},${curve[2]},${curve[3]}`:`${easing}|${t}`;
 const hit=easingCache.get(key);if(hit!==undefined)return hit;
 let value:number;
 switch(easing){case 'smooth':value=t*t*(3-2*t);break;case 'ease-in':value=sineIn(t);break;case 'ease-out':value=sineOut(t);break;case 'hold':value=0;break;
 case 'spring':value=springSettle(t);break;
 case 'bezier':{const [x1,y1,x2,y2]=normalizeCurve(curve);const cubic=(u:number,a:number,b:number)=>3*(1-u)**2*u*a+3*(1-u)*u*u*b+u**3;let lo=0,hi=1;for(let i=0;i<24;i++){const m=(lo+hi)/2;if(cubic(m,x1,x2)<t)lo=m;else hi=m;}value=cubic((lo+hi)/2,y1,y2);break;}
 default:value=t;}
 if(easingCache.size>=4096)easingCache.clear();
 easingCache.set(key,value);
 return value;
}
export function normalizeTracks(raw:unknown):MotionTracks {
 const out:MotionTracks={}; if(!raw || typeof raw!=='object')return out;
 for(const p of MOTION_PROPERTIES){const list=(raw as Record<string,unknown>)[p];if(!Array.isArray(list))continue;
  const keys=new Map<number,MotionKey>();for(const k of list.slice(0,200)){if(!k||typeof k.at!=='number'||!Number.isFinite(k.at)||typeof k.value!=='number'||!Number.isFinite(k.value))continue;
   const at=Math.round(clamp(k.at,0,1)*10000)/10000;keys.set(at,{at,value:clamp(k.value,...MOTION_LIMITS[p]),easing:KEY_EASINGS.includes(k.easing)?k.easing:'linear',...(k.easing==='bezier'?{curve:normalizeCurve(k.curve)}:{})});}
  if(keys.size)out[p]=[...keys.values()].sort((a,b)=>a.at-b.at);
 }return out;
}
export function sampleTrack(keys:MotionKey[]|undefined,p:number,fallback:number):number{
 if(!keys?.length)return fallback; if(!Number.isFinite(p))p=0;
 if(p<=keys[0].at)return keys[0].value;
 // Binary search: dense tracks (up to 200 keys) are sampled per layer per frame.
 let lo=0,hi=keys.length-1;
 while(hi-lo>1){const mid=(lo+hi)>>1;if(keys[mid].at<=p)lo=mid;else hi=mid;}
 const a=keys[lo],b=keys[hi];
 if(p>=b.at)return b.value;
 const t=easingProgress(a.easing,(p-a.at)/(b.at-a.at),a.curve);
 return a.value+(b.value-a.value)*t;
}
const normalizedCache=new WeakMap<object,MotionTracks>();
const NO_PHYSICS={x:0,y:0,rotation:0};
export function motionPose(el:CanvasElement,time:number,duration:number){
 const raw=el.motionTracks as object|undefined;
 let tracks=raw?normalizedCache.get(raw):undefined;
 if(!tracks){tracks=normalizeTracks(el.motionTracks);if(raw)normalizedCache.set(raw,tracks);}const p=duration>0?clamp(time/duration,0,1):0;
 // Most layers carry no physics; skip normalize+allocation for them.
 // Physics starts when the layer enters (its delay/cue), like loop
 // motion — not at clip zero. Otherwise a relation cued on its spoken
 // word pre-rolls invisibly: gravity has already landed, bounce is
 // mid-rebound and spring/oscillation have decayed before anyone
 // sees them. Negative/non-finite delays mean no delay.
 const physicsTime=time-(Number.isFinite(el.delay)?Math.max(0,el.delay):0);
 const offset=el.physicsMotion?physicsOffset(el.physicsMotion,physicsTime):NO_PHYSICS;
 return {x:sampleTrack(tracks.x,p,el.x)+offset.x,y:sampleTrack(tracks.y,p,el.y)+offset.y,rotation:sampleTrack(tracks.rotation,p,el.rotation??0)+offset.rotation,opacity:clamp(sampleTrack(tracks.opacity,p,el.opacity??1),0,1),scale:clamp(sampleTrack(tracks.scale,p,1),.01,8)};
}
export function putKey(tracks:MotionTracks|undefined,property:MotionProperty,key:MotionKey):MotionTracks{const clean=normalizeTracks(tracks);const at=Math.round(clamp(key.at,0,1)*10000)/10000;return normalizeTracks({...clean,[property]:[...(clean[property]??[]).filter(k=>k.at!==at),{...key,at}]});}
export function removeKey(tracks:MotionTracks|undefined,property:MotionProperty,at:number):MotionTracks{const clean=normalizeTracks(tracks);return normalizeTracks({...clean,[property]:(clean[property]??[]).filter(k=>k.at!==at)});}

/** Clip-relative, editable emphasis. Never replaces an existing scale track. */
export function emphasisTracks(tracks:MotionTracks|undefined, cue:number, duration:number, strength=.045):MotionTracks {
 const clean=normalizeTracks(tracks);
 if(clean.scale?.length || !Number.isFinite(cue) || !Number.isFinite(duration) || duration<=0 || cue<.12 || cue+.25>duration)return clean;
 const peak=clamp(1+strength,1,1.12), attack=Math.min(.18,cue), release=Math.min(.38,duration-cue);
 // Attack rises from rest ('smooth': zero slope at both ends), like
 // the release. The old 'ease-out' attack followed a flat hold, so
 // scale velocity teleported from 0 to its maximum in one frame —
 // measured 14.5% of the whole emphasis in the first 60fps frame
 // (strength .085, attack .18s): the layer popped bigger instead
 // of swelling onto the cue word. Peak velocity is unchanged in
 // character (smoothstep 1.5x mean vs sine ease-out 1.57x) and the
 // peak still lands exactly on the cue with zero slope.
 return normalizeTracks({...clean,scale:[{at:0,value:1,easing:'linear'},{at:(cue-attack)/duration,value:1,easing:'smooth'},{at:cue/duration,value:peak,easing:'smooth'},{at:(cue+release)/duration,value:1,easing:'linear'},{at:1,value:1,easing:'linear'}]});
}

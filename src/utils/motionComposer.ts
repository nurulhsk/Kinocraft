import {gsap} from 'gsap';
import {interpolate} from 'remotion';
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
const quadraticIn=gsap.parseEase('power1.in');
const quadraticOut=gsap.parseEase('power1.out');
export type BezierCurve = [number,number,number,number];
export const DEFAULT_CURVE:BezierCurve=[.25,.1,.25,1];
export function normalizeCurve(raw:unknown):BezierCurve {
 if(!Array.isArray(raw)||raw.length!==4||!raw.every(v=>typeof v==='number'&&Number.isFinite(v)))return [...DEFAULT_CURVE];
 return [clamp(raw[0],0,1),clamp(raw[1],-2,3),clamp(raw[2],0,1),clamp(raw[3],-2,3)];
}
export function easingProgress(easing:KeyEasing,t:number,curve?:BezierCurve):number {
 t=clamp(t,0,1);if(t===0||t===1)return t;
 switch(easing){case 'smooth':return t*t*(3-2*t);case 'ease-in':return quadraticIn(t);case 'ease-out':return quadraticOut(t);case 'hold':return 0;
 case 'spring':return 1-Math.exp(-7*t)*Math.cos(12*t) - t*Math.exp(-7)*(-Math.cos(12));
 case 'bezier':{const [x1,y1,x2,y2]=normalizeCurve(curve);const cubic=(u:number,a:number,b:number)=>3*(1-u)**2*u*a+3*(1-u)*u*u*b+u**3;let lo=0,hi=1;for(let i=0;i<24;i++){const m=(lo+hi)/2;if(cubic(m,x1,x2)<t)lo=m;else hi=m;}return cubic((lo+hi)/2,y1,y2);}
 default:return t;}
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
 for(let i=1;i<keys.length;i++){const a=keys[i-1],b=keys[i];if(p===b.at)return b.value;if(p<b.at){const t=easingProgress(a.easing,(p-a.at)/(b.at-a.at),a.curve);return interpolate(t,[0,1],[a.value,b.value],{extrapolateLeft:'extend',extrapolateRight:'extend'});}}
 return keys[keys.length-1].value;
}
const normalizedCache=new WeakMap<object,MotionTracks>();
export function motionPose(el:CanvasElement,time:number,duration:number){
 const raw=el.motionTracks as object|undefined;
 let tracks=raw?normalizedCache.get(raw):undefined;
 if(!tracks){tracks=normalizeTracks(el.motionTracks);if(raw)normalizedCache.set(raw,tracks);}const p=duration>0?clamp(time/duration,0,1):0;
 const offset=physicsOffset(el.physicsMotion,time);
 return {x:sampleTrack(tracks.x,p,el.x)+offset.x,y:sampleTrack(tracks.y,p,el.y)+offset.y,rotation:sampleTrack(tracks.rotation,p,el.rotation??0)+offset.rotation,opacity:clamp(sampleTrack(tracks.opacity,p,el.opacity??1),0,1),scale:clamp(sampleTrack(tracks.scale,p,1),.01,8)};
}
export function putKey(tracks:MotionTracks|undefined,property:MotionProperty,key:MotionKey):MotionTracks{const clean=normalizeTracks(tracks);const at=Math.round(clamp(key.at,0,1)*10000)/10000;return normalizeTracks({...clean,[property]:[...(clean[property]??[]).filter(k=>k.at!==at),{...key,at}]});}
export function removeKey(tracks:MotionTracks|undefined,property:MotionProperty,at:number):MotionTracks{const clean=normalizeTracks(tracks);return normalizeTracks({...clean,[property]:(clean[property]??[]).filter(k=>k.at!==at)});}

/** Clip-relative, editable emphasis. Never replaces an existing scale track. */
export function emphasisTracks(tracks:MotionTracks|undefined, cue:number, duration:number, strength=.045):MotionTracks {
 const clean=normalizeTracks(tracks);
 if(clean.scale?.length || !Number.isFinite(cue) || !Number.isFinite(duration) || duration<=0 || cue<.12 || cue+.25>duration)return clean;
 const peak=clamp(1+strength,1,1.12), attack=Math.min(.18,cue), release=Math.min(.38,duration-cue);
 return normalizeTracks({...clean,scale:[{at:0,value:1,easing:'linear'},{at:(cue-attack)/duration,value:1,easing:'ease-out'},{at:cue/duration,value:peak,easing:'smooth'},{at:(cue+release)/duration,value:1,easing:'linear'},{at:1,value:1,easing:'linear'}]});
}

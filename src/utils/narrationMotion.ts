import type {Scene,CanvasElement} from '../types/studio';
import {clipWindow} from './layerClips';
import {emphasisTracks} from './motionComposer';
export type NarrationMotionMode='off'|'subtle'|'expressive';
export interface NarrationMotionOptions {mode:NarrationMotionMode; camera:boolean; cuts:boolean}
const eligible=new Set(['heading','body','metric','callout','stat-pair','chart','donut-chart','line-chart','funnel-chart','progress-bar','checklist','process-flow','comparison','vector-icon','animated-graphic','image','browser-card']);
const featured=new Set(['heading','metric','callout','stat-pair']);
export function narrationMotion(scene:Scene, beatOffsets:readonly number[], options:NarrationMotionOptions):Scene {
 if(options.mode==='off'||!Number.isFinite(scene.duration)||scene.duration<.8)return scene;
 const d=scene.duration, expressive=options.mode==='expressive';
 const beats=[...new Set(beatOffsets.filter(t=>Number.isFinite(t)&&t>=.12&&t<=d-.25))].sort((a,b)=>a-b);
 // No synthetic acoustic beats: without valid cues leave motion unchanged.
 if(!beats.length)return scene;
 const candidates=scene.elements.filter(e=>eligible.has(e.type)&&!e.hidden&&!e.locked&&!e.layerLink&&!Object.values(e.motionTracks??{}).some(k=>k.length));
 const emphasis=candidates.find(e=>featured.has(e.type));
 const updates=new Map<string,CanvasElement>();
 let lastReveal=-Infinity;
 // Existing authored delays establish narrative order. Only align to nearby later accents.
 for(const e of [...candidates].sort((a,b)=>a.delay-b.delay||a.zIndex-b.zIndex)){
  const w=clipWindow(e,d),len=w.end-w.start, delay=Math.max(0,e.delay||0), entrance=e.animDuration??.55;
  if(len<.55||delay+entrance>len)continue;
  const target=w.start+delay;
  const beat=beats.find(b=>b>=target&&b-target<=.32&&b>=lastReveal+.12&&b+entrance+.1<=w.end);
  const newDelay=e.animation!=='none'&&delay>.08&&beat!==undefined?beat-w.start:delay;
  if(newDelay!==delay)lastReveal=w.start+newDelay;
  let next:CanvasElement={...e,delay:newDelay};
  if(e===emphasis&&(!e.loopAnimation||e.loopAnimation==='none')&&!e.physicsMotion){
   const accent=beats.find(b=>b>=w.start+newDelay+entrance+.12&&b+.38<=w.end);
   if(accent!==undefined)next={...next,motionTracks:emphasisTracks(e.motionTracks,accent-w.start,len,expressive?.085:.035)};
  }
  updates.set(e.id,next);
 }
 let result:Scene={...scene,elements:scene.elements.map(e=>updates.get(e.id)??e)};
 // Optional restrained lean-in, on the separate object layer
 // itself — never a whole-frame camera: background never moves
 // (owner 2026-12-24 19:21 IST), object/effect layers carry
 // movement. Skipped when the layer already has a scale track
 // (emphasis/authored) or scaling would leave the frame.
 if(options.camera&&!scene.cameraMotion&&d>=2.5&&candidates.length){
  const cue=beats.find(b=>b>=.25&&b<=d-1);
  const target=emphasis??candidates[0];
  const current=updates.get(target.id)??target;
  const zoom=expressive?1.06:1.035,growX=target.width*(zoom-1)/2,growY=target.height*(zoom-1)/2;
  if(cue!==undefined&&!current.motionTracks?.scale?.length
   &&target.x-growX>=0&&target.y-growY>=0&&target.x+target.width+growX<=100&&target.y+target.height+growY<=100){
   const moved={...current,motionTracks:{...current.motionTracks,scale:[{at:+(cue/d).toFixed(4),value:1,easing:'smooth' as const},{at:.95,value:zoom,easing:'smooth' as const}]}};
   result={...result,elements:result.elements.map(e=>e.id===target.id?moved:e)};
  }
 }
 if(options.cuts&&!scene.captionWindow&&scene.transitionSource!=='manual')result={...result,transition:'cut',transitionSource:'smart',transitionReason:'Preserve narration scene boundary'};
 return result;
}

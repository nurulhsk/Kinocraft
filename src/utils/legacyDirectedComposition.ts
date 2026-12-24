import type {CanvasElement,Scene} from '../types/studio';
import type {UploadedMediaItem} from './smartDirectorEngine';
import {validateComposition} from '../../pulseDirectorContract.mjs';
import {normalizeTracks,type MotionKey} from './motionComposer';
import {validateVector,type VectorDocument} from './vectorDocument';
export interface DirectedLayer {label:string;kind:'vector'|'text'|'media';x:number;y:number;width:number;height:number;color:string;text?:string;mediaId?:string;fontSize?:number;viewBox?:VectorDocument['viewBox'];paths?:VectorDocument['paths'];motion?:{property:string;at:number;value:number}[]}
export interface DirectedComposition {background:string;layers:DirectedLayer[];camera?:{fromX:number;fromY:number;fromZoom:number;toX:number;toY:number;toZoom:number};grade?:{exposure:number;contrast:number;saturation:number;warmth:number}}
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
// Background never moves (owner 2026-12-24): a directed
// composition's camera used to become a whole-frame cameraMotion,
// dragging the background with every object. The camera intent now
// lands on the object layers themselves — a gentle capped lean
// in/out plus a small drift against the planned pan — while the
// background and text layers stay still. Movement is moved, not
// deleted; a still plan invents nothing, and authored object
// motion is never fought or stacked on.
function cameraToObjectMotion(elements:CanvasElement[],kinds:DirectedLayer['kind'][],c:NonNullable<DirectedComposition['camera']>):CanvasElement[]{
 const lean=clamp((c.toZoom/Math.max(c.fromZoom,.01)-1)*.2,-.06,.06);
 const driftX=clamp(-(c.toX-c.fromX)*.15,-2,2),driftY=clamp(-(c.toY-c.fromY)*.15,-2,2);
 if(Math.abs(lean)<.002&&Math.abs(driftX)<.05&&Math.abs(driftY)<.05)return elements;
 let objectIndex=0;
 return elements.map((el,i)=>{
  if(kinds[i]==='text')return el;
  const tracks=normalizeTracks(el.motionTracks);
  const index=objectIndex++;
  if(tracks.x||tracks.y||tracks.scale)return el;
  // Each object answers a little less than the one before, so a
  // multi-object scene never leans in lockstep.
  const share=Math.max(.55,1-index*.15);
  const keys=(from:number,to:number):MotionKey[]=>[{at:0,value:from,easing:'smooth'},{at:1,value:to,easing:'smooth'}];
  return {...el,motionTracks:normalizeTracks({...tracks,
   ...(Math.abs(lean*share)>=.002?{scale:keys(1,1+lean*share)}:{}),
   ...(Math.abs(driftX*share)>=.05?{x:keys(el.x,el.x+driftX*share)}:{}),
   ...(Math.abs(driftY*share)>=.05?{y:keys(el.y,el.y+driftY*share)}:{}),
  })};
 });
}
export function compileComposition(scene:Scene,composition:DirectedComposition,media:UploadedMediaItem[]):Scene{
 validateComposition(composition,media.map(m=>m.id));
 const assets=new Map(media.map(m=>[m.id,m]));
 const directed:CanvasElement[]=composition.layers.map((l,i)=>{
  const tracks:Record<string,unknown[]>={};for(const k of l.motion??[])(tracks[k.property]??=[]).push({at:k.at,value:k.value,easing:'smooth'});
  const base:CanvasElement={id:`${scene.id}-directed-${i}`,type:l.kind==='text'?'heading':'image',label:l.label,x:l.x,y:l.y,width:l.width,height:l.height,color:l.color,fontSize:l.fontSize??20,opacity:1,animation:'none',delay:0,zIndex:i+1,motionTracks:normalizeTracks(tracks)};
  if(l.kind==='vector'){const vectorForge:VectorDocument={viewBox:l.viewBox??[0,0,100,100],paths:l.paths!};validateVector(vectorForge);return {...base,vectorForge};}
  if(l.kind==='media')return {...base,imageUrl:assets.get(l.mediaId!)!.previewUrl};
  return {...base,text:l.text};
 });
 const c=composition.camera,g=composition.grade;
 const elements=c?cameraToObjectMotion(directed,composition.layers.map(l=>l.kind),c):directed;
 // No automatic whole-frame camera survives compilation; only a
 // camera she set herself (manual marker) is kept.
 const cameraMotion=scene.cameraMotion?.manual?scene.cameraMotion:undefined;
 return {...scene,cameraMotion,...(g?{colorGrade:{enabled:true,...g,hue:0,fade:0}}:{}),backgroundType:'solid',backgroundColor:composition.background,backgroundImage:undefined,backgroundGradient:undefined,elements};
}

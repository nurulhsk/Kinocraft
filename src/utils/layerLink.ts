import type { CanvasElement, Scene } from '../types/studio';
import { motionPose } from './motionComposer';
import { clipWindow } from './layerClips';
import { computeElementAnimationState } from './timeline';
export interface LayerLink { parentId:string; anchorX:number; anchorY:number; anchorRotation:number }
export function parentChain(elements:CanvasElement[], childId:string): CanvasElement[] {
  const map=new Map(elements.map(e=>[e.id,e])); const seen=new Set([childId]); const result:CanvasElement[]=[]; let child=map.get(childId);
  while(child?.layerLink){const l=child.layerLink; if(![l.anchorX,l.anchorY,l.anchorRotation].every(Number.isFinite))return []; const p=map.get(l.parentId); if(!p)break; if(seen.has(p.id))return []; seen.add(p.id);result.unshift(p);child=p;} return result;
}
export function canLink(elements:CanvasElement[],childId:string,parentId:string):boolean {
 const map=new Map(elements.map(e=>[e.id,e])); if(!map.has(childId)||!map.has(parentId)||childId===parentId)return false; const seen=new Set([childId]);let p=map.get(parentId);while(p){if(seen.has(p.id))return false;seen.add(p.id);p=p.layerLink?map.get(p.layerLink.parentId):undefined;}return true;
}
export function makeLink(parent:CanvasElement):LayerLink {return {parentId:parent.id,anchorX:parent.x+parent.width/2,anchorY:parent.y+parent.height/2,anchorRotation:parent.rotation??0};}
export function linkedTransforms(scene:Scene,child:CanvasElement,time:number,width:number,height:number,unit:number){
 const chain=parentChain(scene.elements,child.id);return chain.map((parent,i)=>{const link=(chain[i+1]??child).layerLink!;const w=clipWindow(parent,scene.duration);const t=Math.max(0,Math.min(w.end-w.start,time-w.start));const pose=motionPose(parent,t,w.end-w.start);const anim=computeElementAnimationState({...parent,opacity:pose.opacity},t,w.end-w.start);return {x:(pose.x+parent.width/2)*width/100+anim.translateX*unit,y:(pose.y+parent.height/2)*height/100+anim.translateY*unit,anchorX:link.anchorX*width/100,anchorY:link.anchorY*height/100,rotation:(pose.rotation+anim.rotationDelta-link.anchorRotation)*Math.PI/180,scale:pose.scale*anim.scale};});
}
export function applyLinkedTransforms(ctx:CanvasRenderingContext2D,scene:Scene,child:CanvasElement,time:number,width:number,height:number,unit:number){for(const p of linkedTransforms(scene,child,time,width,height,unit)){ctx.translate(p.x,p.y);ctx.rotate(p.rotation);ctx.scale(p.scale,p.scale);ctx.translate(-p.anchorX,-p.anchorY);}}
export function cloneLinkedLayers(elements:CanvasElement[],idFor:(index:number)=>string):CanvasElement[]{const ids=new Map(elements.map((e,i)=>[e.id,idFor(i)]));return elements.map(e=>({...e,id:ids.get(e.id)!,layerLink:e.layerLink&&ids.has(e.layerLink.parentId)?{...e.layerLink,parentId:ids.get(e.layerLink.parentId)!}:undefined}));}

import type {CanvasElement,Scene} from '../types/studio';
import type {UploadedMediaItem} from './smartDirectorEngine';
import {validateComposition} from '../../pulseDirectorContract.mjs';
import {normalizeTracks} from './motionComposer';
import {validateVector,type VectorDocument} from './vectorDocument';
export interface DirectedLayer {label:string;kind:'vector'|'text'|'media';x:number;y:number;width:number;height:number;color:string;text?:string;mediaId?:string;fontSize?:number;viewBox?:VectorDocument['viewBox'];paths?:VectorDocument['paths'];motion?:{property:string;at:number;value:number}[]}
export interface DirectedComposition {background:string;layers:DirectedLayer[];camera?:{fromX:number;fromY:number;fromZoom:number;toX:number;toY:number;toZoom:number};grade?:{exposure:number;contrast:number;saturation:number;warmth:number}}
export function compileComposition(scene:Scene,composition:DirectedComposition,media:UploadedMediaItem[]):Scene{
 validateComposition(composition,media.map(m=>m.id));
 const assets=new Map(media.map(m=>[m.id,m]));
 const elements:CanvasElement[]=composition.layers.map((l,i)=>{
  const tracks:Record<string,unknown[]>={};for(const k of l.motion??[])(tracks[k.property]??=[]).push({at:k.at,value:k.value,easing:'smooth'});
  const base:CanvasElement={id:`${scene.id}-directed-${i}`,type:l.kind==='text'?'heading':'image',label:l.label,x:l.x,y:l.y,width:l.width,height:l.height,color:l.color,fontSize:l.fontSize??20,opacity:1,animation:'none',delay:0,zIndex:i+1,motionTracks:normalizeTracks(tracks)};
  if(l.kind==='vector'){const vectorForge:VectorDocument={viewBox:l.viewBox??[0,0,100,100],paths:l.paths!};validateVector(vectorForge);return {...base,vectorForge};}
  if(l.kind==='media')return {...base,imageUrl:assets.get(l.mediaId!)!.previewUrl};
  return {...base,text:l.text};
 });
 const c=composition.camera,g=composition.grade;
 return {...scene,...(c?{cameraMotion:{enabled:true,from:{x:c.fromX,y:c.fromY,zoom:c.fromZoom},to:{x:c.toX,y:c.toY,zoom:c.toZoom},easing:'smooth' as const,start:0,end:100}}:{}),...(g?{colorGrade:{enabled:true,...g,hue:0,fade:0}}:{}),backgroundType:'solid',backgroundColor:composition.background,backgroundImage:undefined,backgroundGradient:undefined,elements};
}

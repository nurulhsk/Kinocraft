import {validateMotionTracks} from './motionValidation';
import type {CanvasElement, Scene} from '../types/studio';
import {hasVisiblePulseLayer} from './pulseGenerationSafety';
export type PulseQualityIssue = {sceneId:string; layerId?:string; code:string; corrected:boolean};
const finite = Number.isFinite;
const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
const visual=(e:CanvasElement)=>e.label.startsWith('AssetVault · ');
const overlap=(a:CanvasElement,b:CanvasElement)=>Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>0.001&&Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>0.001;
// Generated scenes only. Never alter speech timing, engine payloads or intentional motion.
export function inspectPulseQuality(input:readonly Scene[]):{scenes:Scene[];issues:PulseQualityIssue[]} {
 const issues:PulseQualityIssue[]=[];
 const scenes=input.map(scene=>{
  const report=(code:string,corrected:boolean,e?:CanvasElement)=>issues.push({sceneId:scene.id,layerId:e?.id,code,corrected});
  const elements=scene.elements.map(e=>({...e}));
  const assets=elements.filter(visual);
  if(!assets.length)report('missing-visual',false);
  const bottom=elements.some(e=>e.label==='Narrated statistic')?76:82;
  for(const e of assets){
   if(e.hidden||!finite(e.opacity)||e.opacity<=0){e.hidden=false;e.opacity=1;report('invisible-asset',true,e);}
   if(e.opacity>1){e.opacity=1;report('opacity-range',true,e);}
   if(![e.x,e.y,e.width,e.height].every(finite)||e.width<=0||e.height<=0){e.x=8;e.y=10;e.width=84;e.height=bottom-10;report('invalid-geometry',true,e);}
   const factor=Math.min(1,84/e.width,(bottom-10)/e.height);
   const w=e.width*factor,h=e.height*factor,x=clamp(e.x,8,92-w),y=clamp(e.y,10,bottom-h);
   if(Math.abs(x-e.x)>1e-6||Math.abs(y-e.y)>1e-6||factor<1-1e-6){Object.assign(e,{x,y,width:w,height:h});report('unsafe-bounds',true,e);}
   const c=e.clipWindow;
   if(c&&(!finite(c.start)||!finite(c.end)||c.start<0||c.end>scene.duration+.001||c.end<=c.start))report('invalid-clip-window',false,e);
  }
  const concurrent=(a:CanvasElement,b:CanvasElement)=>Math.min(a.clipWindow?.end??scene.duration,b.clipWindow?.end??scene.duration)>Math.max(a.clipWindow?.start??0,b.clipWindow?.start??0);
  if(assets.some((a,i)=>assets.slice(i+1).some(b=>overlap(a,b)&&concurrent(a,b)))){
   // Repack only when static collision exists. Preserve each asset's aspect ratio and order.
   const n=assets.length,cols=Math.ceil(Math.sqrt(n)),rows=Math.ceil(n/cols),gap=Math.min(4,42/cols, (bottom-10)/rows/2);
   const w=(84-gap*(cols-1))/cols,h=(bottom-10-gap*(rows-1))/rows;
   assets.forEach((e,i)=>{const row=Math.floor(i/cols),count=Math.min(cols,n-row*cols),scale=Math.min(w/e.width,h/e.height),ew=e.width*scale,eh=e.height*scale;Object.assign(e,{x:8+(84-count*w-(count-1)*gap)/2+(i%cols)*(w+gap)+(w-ew)/2,y:10+row*(h+gap)+(h-eh)/2,width:ew,height:eh});});
   report('static-overlap',true);
  }
  for(const e of assets){if(e.width<5||e.height<5)report('small-visual',false,e);}
  // Diagnostic only: explicit scale key poses, not rendered frames or native entrances.
  for(const e of assets){
   const tracks=e.motionTracks;
   if(!tracks)continue;
   for(const code of validateMotionTracks(tracks))report(code,false,e);
   if(e.rotation||tracks.rotation?.length||tracks.x?.length||tracks.y?.length)continue;
   if(tracks.scale?.some(k=>{const w=e.width*k.value,h=e.height*k.value,cx=e.x+e.width/2,cy=e.y+e.height/2;return finite(k.value)&&k.value>0&&(cx-w/2<0||cx+w/2>100||cy-h/2<0||cy+h/2>100);}))report('scale-key-frame-clipping',false,e);
  }
  // Measure uncovered intervals after the first visual appears; intentional opening/ending holds are excluded.
  const windows=assets.map(e=>e.clipWindow??{start:0,end:scene.duration}).filter(c=>finite(c.start)&&finite(c.end)&&c.start>=0&&c.end<=scene.duration+.001&&c.end>c.start).sort((a,b)=>a.start-b.start);
  let coveredUntil=windows[0]?.end??0;
  for(const c of windows.slice(1)){if(c.start-coveredUntil>.5)report('interior-visual-gap',false);coveredUntil=Math.max(coveredUntil,c.end);}
  return {...scene,elements};
 });
 return {scenes,issues};
}

/** Final, read-only validation: never unhide intentionally replaced assets
 * or retime engine-generated content merely to make a report look clean. */
export function inspectFinalPulseQuality(scenes:readonly Scene[]):PulseQualityIssue[]{
 const issues:PulseQualityIssue[]=[];
 for(const scene of scenes){
  const report=(code:string,e?:CanvasElement)=>issues.push({sceneId:scene.id,layerId:e?.id,code,corrected:false});
  const visible=scene.elements.filter(e=>!e.hidden);
  if(!visible.some(e=>hasVisiblePulseLayer(e,scene.duration)))report('missing-visual');
  for(const e of visible){
   if(!Number.isFinite(e.opacity)||e.opacity<0||e.opacity>1)report('opacity-range',e);
   if(![e.x,e.y,e.width,e.height].every(finite)||e.width<=0||e.height<=0)report('invalid-geometry',e);
   const c=e.clipWindow;
   if(c&&(!finite(c.start)||!finite(c.end)||c.start<0||c.end>scene.duration+.003||c.end<=c.start))report('invalid-clip-window',e);
   for(const code of validateMotionTracks(e.motionTracks??{}))report(code,e);
  }
  const assets=visible.filter(visual);
  const concurrent=(a:CanvasElement,b:CanvasElement)=>Math.min(a.clipWindow?.end??scene.duration,b.clipWindow?.end??scene.duration)>Math.max(a.clipWindow?.start??0,b.clipWindow?.start??0);
  if(assets.some((a,i)=>assets.slice(i+1).some(b=>overlap(a,b)&&concurrent(a,b))))report('static-overlap');
 }
 return issues;
}

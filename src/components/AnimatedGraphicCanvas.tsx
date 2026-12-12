import { useEffect, useRef, useState } from 'react';
import { drawAnimatedGraphic } from '../utils/animatedGraphics';
import type { CanvasElement } from '../types/studio';
type Props = { graphic: Pick<CanvasElement,'color'|'secondaryColor'|'graphicSpeed'|'graphicIntensity'|'graphicKind'|'graphicFlowSpeed'|'graphicMechanismSpeed'|'sceneParts'|'dataMotion'|'geoMotion'|'documentary'>; time: number; hoverPlay?: boolean };
export function AnimatedGraphicCanvas({graphic,time,hoverPlay=false}:Props){
 const ref=useRef<HTMLCanvasElement>(null);
 const [hover,setHover]=useState(false);
 useEffect(()=>{
  const canvas=ref.current; if(!canvas)return;
  const ctx=canvas.getContext('2d');if(!ctx)return;
  let frame=0;const start=performance.now();
  const paint=(now:number)=>{
   const rect=canvas.getBoundingClientRect();const dpr=Math.min(2,window.devicePixelRatio||1);
   const w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));
   if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;
   ctx.clearRect(0,0,w,h);drawAnimatedGraphic(ctx,graphic,time+(hoverPlay&&hover?(now-start)/1000:0),0,0,w,h);
   if(hoverPlay&&hover)frame=requestAnimationFrame(paint);
  };
  paint(start);const observer=new ResizeObserver(()=>{if(!(hoverPlay&&hover))paint(performance.now());});observer.observe(canvas);
  return()=>{cancelAnimationFrame(frame);observer.disconnect();};
 },[graphic,time,hoverPlay,hover]);
 return <canvas ref={ref} className="block w-full h-full" aria-label="Animated graphic" onPointerEnter={()=>hoverPlay&&setHover(true)} onPointerLeave={()=>setHover(false)} />;
}

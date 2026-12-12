import { useEffect, useRef } from 'react';
import type { CanvasElement } from '../types/studio';
import { drawTypeMotion, normalizeTypeMotion } from '../utils/typeMotion';
import { layerCanvasFont } from '../utils/layerFonts';
export function TypeMotionCanvas({element,time,unit}:{element:CanvasElement;time:number;unit:number}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{const canvas=ref.current;if(!canvas)return;let alive=true;
 const paint=()=>{if(!alive)return;const s=normalizeTypeMotion(element.typeMotion);if(!s)return;const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;const dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=Math.ceil(w*dpr);canvas.height=Math.ceil(h*dpr);const ctx=canvas.getContext('2d');if(!ctx)return;ctx.scale(dpr,dpr);const size=Math.round(element.fontSize*1.15*unit);ctx.font=layerCanvasFont(element,element.type==='heading'?`700 ${size}px "Plus Jakarta Sans", sans-serif`:`400 ${size}px "DM Sans", sans-serif`);ctx.fillStyle=element.color;ctx.textAlign='left';ctx.textBaseline='top';drawTypeMotion(ctx,element.text??'',0,0,w,size,size*(element.type==='heading'?1.18:1.38),time,s,unit);};
 paint();const observer=new ResizeObserver(paint);observer.observe(canvas);document.fonts?.ready.then(paint);return()=>{alive=false;observer.disconnect();};},[element,time,unit]);
 return <canvas ref={ref} className="w-full h-full block pointer-events-none" aria-label={element.text??'Animated text'}/>;
}

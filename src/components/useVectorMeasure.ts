import {useEffect,useState} from 'react';
import type {KeyboardEvent,PointerEvent} from 'react';
import {vectorMeasurement,type VectorMeasurePoint} from '../utils/vectorMeasure';

type Options={
  enabled:boolean;
  /** Optional existing anchor snapping; never silently clamp to the canvas. */
  resolvePoint?:(p:VectorMeasurePoint,e:PointerEvent<SVGSVGElement>)=>VectorMeasurePoint;
};
function locate(e:PointerEvent<SVGSVGElement>):VectorMeasurePoint|undefined{
  const svg=e.currentTarget,m=svg.getScreenCTM();
  if(!m)return;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse()),box=svg.viewBox.baseVal;
  if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<box.x||p.x>box.x+box.width||p.y<box.y||p.y>box.y+box.height)return;
  return {x:p.x,y:p.y};
}
const movements:Record<string,readonly [number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
export function useVectorMeasure({enabled,resolvePoint}:Options){
  const [from,setFrom]=useState<VectorMeasurePoint>();
  const [to,setTo]=useState<VectorMeasurePoint>();
  const [hover,setHover]=useState<VectorMeasurePoint>();
  const [keyboard,setKeyboard]=useState<VectorMeasurePoint>();
  function clear(){setFrom(undefined);setTo(undefined);setHover(undefined);setKeyboard(undefined);}
  useEffect(()=>{if(!enabled)clear();},[enabled]);
  function pick(point:VectorMeasurePoint){
    if(!enabled||![point.x,point.y].every(Number.isFinite))return false;
    if(!from||to){setFrom(point);setTo(undefined);setHover(undefined);}
    else{setTo(point);setHover(undefined);}
    return true;
  }
  function down(e:PointerEvent<SVGSVGElement>){
    if(!enabled||e.button!==0||!e.isPrimary)return false;
    const p=locate(e);
    if(!p)return false;
    e.preventDefault();e.stopPropagation();
    e.currentTarget.focus({preventScroll:true});
    setKeyboard(undefined);
    return pick(resolvePoint?.(p,e)??p);
  }
  function move(e:PointerEvent<SVGSVGElement>){
    if(!enabled||!from||to)return false;
    const p=locate(e);
    setHover(p&&(resolvePoint?.(p,e)??p));
    return true;
  }
  function leave(){setHover(undefined);}
  function cancel(){if(!enabled||!from&&!keyboard)return false;clear();return true;}
  function keyDown(e:KeyboardEvent<SVGSVGElement>){
    if(!enabled)return false;
    const box=e.currentTarget.viewBox.baseVal;
    if(e.key==='Escape'&&cancel()){e.preventDefault();e.stopPropagation();return true;}
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault();e.stopPropagation();
      if(!e.repeat)pick(keyboard??{x:box.x+box.width/2,y:box.y+box.height/2});
      return true;
    }
    const shift=movements[e.key];
    if(!shift)return false;
    e.preventDefault();e.stopPropagation();
    const origin=keyboard??hover??{x:box.x+box.width/2,y:box.y+box.height/2};
    const step=e.shiftKey?10:1;
    const point={x:Math.max(box.x,Math.min(box.x+box.width,origin.x+shift[0]*step)),
      y:Math.max(box.y,Math.min(box.y+box.height,origin.y+shift[1]*step))};
    setKeyboard(point);
    if(from&&!to)setHover(point);
    return true;
  }
  const end=to??hover;
  return {from,to,keyboard,measurement:from&&end?vectorMeasurement(from,end):undefined,
    preview:!to,pick,down,move,leave,clear,cancel,keyDown};
}

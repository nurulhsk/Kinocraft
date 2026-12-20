import {useEffect,useRef,useState} from 'react';
import type {KeyboardEvent,PointerEvent} from 'react';
import {
  vectorDraggedShape,type ShapeDragMode,type ShapeDragModifiers,type ShapeDragPoint,
} from '../utils/vectorDragShape';
import type {VectorPrimitiveStyle} from '../utils/vectorPrimitives';
import type {VectorPath} from '../utils/vectorForge';

type Session={
  pointerId?:number; owner?:SVGSVGElement;
  start:ShapeDragPoint;end:ShapeDragPoint;screen?:ShapeDragPoint;screenDistance?:number;
  modifiers:ShapeDragModifiers;
};
type Options={
  mode:ShapeDragMode|null;
  onAdd:(path:VectorPath)=>void;
  onExit:()=>void;
  /** Optional: apply only to the initial anchor; constraints own the opposite corner. */
  snapStart?:(point:ShapeDragPoint,event:PointerEvent<SVGSVGElement>)=>ShapeDragPoint;
  radius?:number;
  style?:VectorPrimitiveStyle;
};
const modifier=(e:{shiftKey:boolean;altKey:boolean}):ShapeDragModifiers=>({square:e.shiftKey,center:e.altKey});
function locate(e:PointerEvent<SVGSVGElement>):ShapeDragPoint|undefined{
  const matrix=e.currentTarget.getScreenCTM();
  if(!matrix)return;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  if(Number.isFinite(p.x)&&Number.isFinite(p.y))return {x:p.x,y:p.y};
}
const inside=(p:ShapeDragPoint)=>p.x>=0&&p.x<=1000&&p.y>=0&&p.y<=1000;
const clamp=(v:number)=>Math.max(0,Math.min(1000,v));

export function useVectorDragShape({mode,onAdd,onExit,snapStart,radius,style}:Options){
  const session=useRef<Session|null>(null);
  const [active,setActive]=useState<Session|null>(null);
  const [keyboardPoint,setKeyboardPoint]=useState<ShapeDragPoint>({x:500,y:500});
  const [keyboardVisible,setKeyboardVisible]=useState(false);

  function sync(next:Session){session.current=next;setActive(next);}
  function clear(){
    const prior=session.current;
    session.current=null;setActive(null);
    if(prior?.pointerId!==undefined&&prior.owner?.hasPointerCapture(prior.pointerId))
      prior.owner.releasePointerCapture(prior.pointerId);
  }
  useEffect(()=>{
    clear();
    setKeyboardVisible(false);
  },[mode]);
  function asShape(s:Session){
    return mode&&vectorDraggedShape(mode,s.start,s.end,s.modifiers,{screenDistance:s.screenDistance,radius,style});
  }
  function commit(s:Session){
    const next=asShape(s);
    if(!next)return false;
    clear();
    onAdd(next);
    return true;
  }
  function sample(s:Session,e:PointerEvent<SVGSVGElement>):Session {
    const p=locate(e);
    if(!p)return s;
    const distance=s.screen?Math.hypot(e.clientX-s.screen.x,e.clientY-s.screen.y):undefined;
    return {...s,end:p,screenDistance:distance,modifiers:modifier(e)};
  }
  function down(e:PointerEvent<SVGSVGElement>){
    if(!mode||session.current||e.button!==0||!e.isPrimary)return false;
    const p=locate(e);
    if(!p||!inside(p))return false;
    const start=snapStart?.(p,e)??p;
    e.preventDefault();e.stopPropagation();
    e.currentTarget.focus({preventScroll:true});
    e.currentTarget.setPointerCapture(e.pointerId);
    setKeyboardVisible(false);
    sync({pointerId:e.pointerId,owner:e.currentTarget,start,end:start,
      screen:{x:e.clientX,y:e.clientY},screenDistance:0,modifiers:modifier(e)});
    return true;
  }
  function move(e:PointerEvent<SVGSVGElement>){
    const current=session.current;
    if(!mode||!current||current.pointerId!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();sync(sample(current,e));return true;
  }
  function up(e:PointerEvent<SVGSVGElement>){
    const current=session.current;
    if(!mode||!current||current.pointerId!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();
    if(!commit(sample(current,e)))clear();
    return true;
  }
  function cancelPointer(e:PointerEvent<SVGSVGElement>){
    if(session.current?.pointerId!==e.pointerId)return false;
    clear();return true;
  }
  function cancelDraft(){
    if(!session.current)return false;
    clear();return true;
  }
  function cancel(){
    if(!mode)return false;
    if(!cancelDraft())onExit();
    return true;
  }
  function keyboardModifiers(e:KeyboardEvent<SVGSVGElement>){
    const current=session.current;
    if(current&&(e.key==='Shift'||e.key==='Alt'))sync({...current,modifiers:modifier(e)});
  }
  function keyDown(e:KeyboardEvent<SVGSVGElement>){
    if(!mode)return false;
    const current=session.current;
    if(e.key==='Escape'){
      e.preventDefault();e.stopPropagation();cancel();return true;
    }
    if(e.key==='Enter'){
      e.preventDefault();e.stopPropagation();
      if(e.repeat)return true;
      if(current){commit({...current,modifiers:modifier(e)});}
      else{
        setKeyboardVisible(true);
        sync({start:keyboardPoint,end:keyboardPoint,modifiers:modifier(e)});
      }
      return true;
    }
    if(e.key==='Shift'||e.key==='Alt'){keyboardModifiers(e);return false;}
    const moves:Record<string,readonly [number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    const move=moves[e.key];
    if(!move||current?.pointerId!==undefined)return false;
    e.preventDefault();e.stopPropagation();
    const step=e.ctrlKey||e.metaKey?1:10;
    const p={x:clamp(keyboardPoint.x+step*move[0]),y:clamp(keyboardPoint.y+step*move[1])};
    setKeyboardPoint(p);setKeyboardVisible(true);
    if(current)sync({...current,end:p,modifiers:modifier(e)});
    return true;
  }
  return {
    preview:active?asShape(active)||null:null,
    crosshair:mode&&keyboardVisible?keyboardPoint:null,
    down,move,up,cancelPointer,cancel,cancelDraft,keyDown,keyUp:keyboardModifiers,
  };
}

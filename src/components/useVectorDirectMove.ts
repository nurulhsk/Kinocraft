import {useEffect,useRef,useState} from 'react';
import type {KeyboardEvent,PointerEvent} from 'react';
import {vectorMoveEdits,vectorMoveFromScreen} from '../utils/vectorDirectMove';
import type {VectorMoveEdit,VectorMoveTarget} from '../utils/vectorDirectMove';

type Options<Id>={
  enabled:boolean;
  targets:readonly VectorMoveTarget<Id>[];
  onCommit:(edits:VectorMoveEdit<Id>[])=>void;
};
type Session<Id>={
  id:number;owner:SVGSVGElement;sx:number;sy:number;
  lastX:number;lastY:number;targets:readonly VectorMoveTarget<Id>[];
};
export function useVectorDirectMove<Id extends string|number>({enabled,targets,onCommit}:Options<Id>){
  const session=useRef<Session<Id>|null>(null);
  const [preview,setPreview]=useState<VectorMoveEdit<Id>[]>([]);
  function clear(){
    const s=session.current;
    session.current=null;setPreview([]);
    if(s?.owner.hasPointerCapture(s.id))s.owner.releasePointerCapture(s.id);
  }
  useEffect(()=>{if(!enabled)clear();},[enabled]);
  function down(e:PointerEvent, svg:SVGSVGElement|null, picked?:Id){
    if(!enabled||session.current||!targets.length||!svg||e.button!==0||!e.isPrimary)return false;
    if(picked!==undefined&&!targets.some(t=>t.id===picked))return false;
    if(!svg.getScreenCTM())return false;
    e.preventDefault();e.stopPropagation();
    svg.focus({preventScroll:true});
    svg.setPointerCapture(e.pointerId);
    session.current={id:e.pointerId,owner:svg,sx:e.clientX,sy:e.clientY,lastX:e.clientX,lastY:e.clientY,targets:[...targets]};
    return true;
  }
  function sample(s:Session<Id>,clientX:number,clientY:number,shift:boolean){
    s.lastX=clientX;s.lastY=clientY;
    const dx=clientX-s.sx,dy=clientY-s.sy;
    const matrix=s.owner.getScreenCTM()?.inverse();
    if(!matrix)return [];
    const model=vectorMoveFromScreen(dx,dy,matrix);
    return model?vectorMoveEdits(s.targets,model,shift):[];
  }
  function move(e:PointerEvent){
    const s=session.current;
    if(!enabled||s?.id!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();
    setPreview(sample(s,e.clientX,e.clientY,e.shiftKey));
    return true;
  }
  function up(e:PointerEvent){
    const s=session.current;
    if(!enabled||s?.id!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();
    const edits=sample(s,e.clientX,e.clientY,e.shiftKey);
    clear();
    if(edits.length)onCommit(edits);
    return true;
  }
  function cancelPointer(e:PointerEvent){
    if(session.current?.id!==e.pointerId)return false;
    clear();return true;
  }
  function cancel(){
    if(!session.current)return false;
    clear();return true;
  }
  function shift(e:KeyboardEvent<SVGSVGElement>){
    const s=session.current;
    if(s&&e.key==='Shift')setPreview(sample(s,s.lastX,s.lastY,e.shiftKey));
  }
  function keyDown(e:KeyboardEvent<SVGSVGElement>){
    if(e.key==='Escape'&&cancel()){
      e.preventDefault();e.stopPropagation();return true;
    }
    shift(e);
    return false;
  }
  return {preview,down,move,up,cancelPointer,cancel,keyDown,keyUp:shift};
}

import {useEffect,useRef,useState} from 'react';
import type {KeyboardEvent,PointerEvent} from 'react';
import type {VectorGraphic,VectorPath} from '../utils/vectorForge';
import {vectorMoveFromScreen} from '../utils/vectorDirectMove';
import {moveVectorLassoAnchors} from '../utils/vectorLassoMove';

type Options={
  enabled:boolean;graphic?:VectorGraphic;pathIndex:number;contour:number;indices:readonly number[];
  onCommit:(graphic:VectorGraphic,pathIndex:number,contour:number,indices:readonly number[],after:VectorPath)=>void;
};
type Session={
  id:number;owner:SVGSVGElement;original:VectorGraphic;pathIndex:number;contour:number;indices:readonly number[];
  sx:number;sy:number;lastX:number;lastY:number;
};
export function useVectorLassoMove({enabled,graphic,pathIndex,contour,indices,onCommit}:Options){
  const session=useRef<Session|null>(null);
  const [preview,setPreview]=useState<VectorPath|null>(null);
  function clear(){
    const s=session.current;
    session.current=null;setPreview(null);
    if(s?.owner.hasPointerCapture(s.id))s.owner.releasePointerCapture(s.id);
  }
  useEffect(()=>{
    const s=session.current;
    if(!enabled||(s&&(s.original!==graphic||s.pathIndex!==pathIndex||s.contour!==contour)))clear();
  },[enabled,graphic,pathIndex,contour]);
  function down(e:PointerEvent,owner:SVGSVGElement|null,index:number){
    if(!enabled||!graphic||!owner||session.current||!e.isPrimary||e.button!==0||e.shiftKey||e.altKey||!indices.includes(index))return false;
    e.preventDefault();e.stopPropagation();
    owner.focus({preventScroll:true});owner.setPointerCapture(e.pointerId);
    session.current={id:e.pointerId,owner,original:graphic,pathIndex,contour,indices:[...indices],
      sx:e.clientX,sy:e.clientY,lastX:e.clientX,lastY:e.clientY};
    return true;
  }
  function sample(s:Session,x:number,y:number,axisLock:boolean){
    s.lastX=x;s.lastY=y;
    const matrix=s.owner.getScreenCTM()?.inverse(),delta=matrix&&vectorMoveFromScreen(x-s.sx,y-s.sy,matrix);
    if(!delta)return;
    const moved=moveVectorLassoAnchors(s.original,s.pathIndex,s.contour,s.indices,delta,axisLock);
    return 'path'in moved&&moved.changed?moved.path:undefined;
  }
  function move(e:PointerEvent){
    const s=session.current;
    if(!enabled||s?.id!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();setPreview(sample(s,e.clientX,e.clientY,e.shiftKey)??null);return true;
  }
  function up(e:PointerEvent){
    const s=session.current;
    if(!enabled||s?.id!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();
    const after=sample(s,e.clientX,e.clientY,e.shiftKey);clear();
    if(after&&s.original===graphic)onCommit(s.original,s.pathIndex,s.contour,s.indices,after);
    return true;
  }
  function cancel(){
    if(!session.current)return false;
    clear();return true;
  }
  function cancelPointer(e:PointerEvent){
    return session.current?.id===e.pointerId&&cancel();
  }
  function shift(e:KeyboardEvent<SVGSVGElement>){
    const s=session.current;
    if(s&&e.key==='Shift')setPreview(sample(s,s.lastX,s.lastY,e.shiftKey)??null);
  }
  return {preview,down,move,up,cancel,cancelPointer,keyDown:shift,keyUp:shift};
}

import {useEffect,useRef,useState} from 'react';
import type {KeyboardEvent,PointerEvent} from 'react';
import type {VectorPath} from '../utils/vectorForge';
import type {TransformPoint} from '../utils/vectorTransform';
import {
  previewVectorDirectTransform,vectorDirectCurveBounds,vectorDirectPivot,vectorDirectTransform,
  type VectorDirectTransformMode,
} from '../utils/vectorDirectTransform';

type Options={
  enabled:boolean;
  path?:VectorPath;
  onCommit:(before:VectorPath,after:VectorPath)=>void;
};
type Session={
  id:number;svg:SVGSVGElement;mode:VectorDirectTransformMode;original:VectorPath;
  pivot:TransformPoint;start:TransformPoint;sx:number;sy:number;lastX:number;lastY:number;
};
const THRESHOLD=4;
function locate(svg:SVGSVGElement,x:number,y:number):TransformPoint|undefined{
  const matrix=svg.getScreenCTM();
  if(!matrix)return;
  const point=new DOMPoint(x,y).matrixTransform(matrix.inverse());
  if(Number.isFinite(point.x)&&Number.isFinite(point.y))return [point.x,point.y];
}

export function useVectorDirectTransform({enabled,path,onCommit}:Options){
  const session=useRef<Session|null>(null);
  const [preview,setPreview]=useState<VectorPath|null>(null);
  const [error,setError]=useState('');
  const bounds=path&&vectorDirectCurveBounds(path);
  function clear(){const s=session.current;session.current=null;setPreview(null);
    if(s?.svg.hasPointerCapture(s.id))s.svg.releasePointerCapture(s.id);
  }
  useEffect(()=>{
    if(!enabled||(session.current&&session.current.original!==path))clear();
    setError('');
  },[enabled,path]);
  function down(e:PointerEvent,svg:SVGSVGElement|null,mode:VectorDirectTransformMode){
    if(!enabled||!path||!bounds||!svg||session.current||!e.isPrimary||e.button!==0)return false;
    const start=locate(svg,e.clientX,e.clientY);
    if(!start)return false;
    e.preventDefault();e.stopPropagation();svg.focus({preventScroll:true});svg.setPointerCapture(e.pointerId);
    session.current={id:e.pointerId,svg,mode,original:path,pivot:vectorDirectPivot(bounds),start,
      sx:e.clientX,sy:e.clientY,lastX:e.clientX,lastY:e.clientY};
    setError('');
    return true;
  }
  function sample(s:Session,x:number,y:number,shift:boolean){
    s.lastX=x;s.lastY=y;
    if(Math.hypot(x-s.sx,y-s.sy)<THRESHOLD)return {path:s.original,changed:false,error:''};
    const p=locate(s.svg,x,y);
    if(!p)return {path:s.original,changed:false,error:'Canvas coordinates are unavailable.'};
    return previewVectorDirectTransform(s.original,vectorDirectTransform(s.mode,s.pivot,s.start,p,shift));
  }
  function update(s:Session,x:number,y:number,shift:boolean){
    const result=sample(s,x,y,shift);
    setPreview(result.changed?result.path:null);
    setError(result.error??'');
  }
  function move(e:PointerEvent){
    const s=session.current;
    if(!enabled||s?.id!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();update(s,e.clientX,e.clientY,e.shiftKey);return true;
  }
  function up(e:PointerEvent){
    const s=session.current;
    if(!enabled||s?.id!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();
    const result=sample(s,e.clientX,e.clientY,e.shiftKey);
    clear();setError(result.error??'');
    if(result.changed&&s.original===path)onCommit(s.original,result.path);
    return true;
  }
  function cancel(){
    if(!session.current)return false;
    clear();setError('');return true;
  }
  function cancelPointer(e:PointerEvent){
    return session.current?.id===e.pointerId&&cancel();
  }
  function shift(e:KeyboardEvent<SVGSVGElement>){
    const s=session.current;
    if(s&&e.key==='Shift')update(s,s.lastX,s.lastY,e.shiftKey);
  }
  function keyDown(e:KeyboardEvent<SVGSVGElement>){
    if(e.key==='Escape'&&cancel()){e.preventDefault();e.stopPropagation();return true;}
    shift(e);return false;
  }
  return {preview,error,bounds,down,move,up,cancel,cancelPointer,keyDown,keyUp:shift};
}

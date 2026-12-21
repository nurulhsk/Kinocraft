import {useEffect,useRef,useState} from 'react';
import type {KeyboardEvent,PointerEvent} from 'react';
import type {VectorPath} from '../utils/vectorForge';
import {appendVectorPencilSample,vectorPencilPath,type VectorPencilOptions,type VectorPencilSample} from '../utils/vectorPencil';

type Session={id:number;owner:SVGSVGElement;samples:VectorPencilSample[]};
type Options={enabled:boolean;onAdd:(path:VectorPath)=>void;onExit:()=>void;style?:VectorPencilOptions};
function sample(svg:SVGSVGElement,e:Pick<PointerEvent,'clientX'|'clientY'>):VectorPencilSample|undefined{
  const matrix=svg.getScreenCTM();
  if(!matrix)return;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  return Number.isFinite(p.x)&&Number.isFinite(p.y)?{point:{x:p.x,y:p.y},screen:{x:e.clientX,y:e.clientY}}:undefined;
}
export function useVectorPencil({enabled,onAdd,onExit,style}:Options){
  const session=useRef<Session|null>(null);
  const frame=useRef<number|null>(null);
  const [preview,setPreview]=useState<VectorPath|null>(null);
  function clear(){
    const current=session.current;
    session.current=null;
    if(frame.current!==null){cancelAnimationFrame(frame.current);frame.current=null;}
    setPreview(null);
    if(current?.owner.hasPointerCapture(current.id))current.owner.releasePointerCapture(current.id);
  }
  useEffect(()=>{if(!enabled)clear();},[enabled]);
  useEffect(()=>()=>{if(frame.current!==null)cancelAnimationFrame(frame.current);},[]);
  function queuePreview(){
    if(frame.current!==null)return;
    frame.current=requestAnimationFrame(()=>{
      frame.current=null;
      setPreview(session.current?vectorPencilPath(session.current.samples,style)??null:null);
    });
  }
  function down(e:PointerEvent<SVGSVGElement>){
    if(!enabled||session.current||e.button!==0||!e.isPrimary)return false;
    const s=sample(e.currentTarget,e);
    if(!s||s.point.x<0||s.point.y<0||s.point.x>1000||s.point.y>1000)return false;
    e.preventDefault();e.stopPropagation();
    e.currentTarget.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId);
    session.current={id:e.pointerId,owner:e.currentTarget,samples:appendVectorPencilSample([],s)};
    return true;
  }
  function move(e:PointerEvent<SVGSVGElement>){
    const s=session.current;
    if(!enabled||s?.id!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();
    const events=e.nativeEvent.getCoalescedEvents?.()??[];
    for(const raw of events.length?events:[e]){
      const next=sample(s.owner,raw);
      if(next)s.samples=appendVectorPencilSample(s.samples,next);
    }
    queuePreview();
    return true;
  }
  function up(e:PointerEvent<SVGSVGElement>){
    const s=session.current;
    if(!enabled||s?.id!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();
    const next=sample(s.owner,e);
    if(next)s.samples=appendVectorPencilSample(s.samples,next,true);
    const path=vectorPencilPath(s.samples,style);
    clear();
    if(path)onAdd(path);
    return true;
  }
  function cancelPointer(e:PointerEvent<SVGSVGElement>){
    if(session.current?.id!==e.pointerId)return false;
    clear();return true;
  }
  function cancelDraft(){
    if(!session.current)return false;
    clear();return true;
  }
  function cancel(){
    if(!enabled)return false;
    if(!cancelDraft())onExit();
    return true;
  }
  function keyDown(e:KeyboardEvent<SVGSVGElement>){
    if(e.key!=='Escape'||!cancel())return false;
    e.preventDefault();e.stopPropagation();return true;
  }
  return {preview,down,move,up,cancel,cancelDraft,cancelPointer,keyDown};
}

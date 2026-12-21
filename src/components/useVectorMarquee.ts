import {useEffect,useRef,useState} from 'react';
import type {KeyboardEvent,PointerEvent} from 'react';
import {selectVectorMarquee,VECTOR_MARQUEE_THRESHOLD_PX,vectorMarqueeBounds,vectorMarqueeMode} from '../utils/vectorMarquee';
import type {VectorMarqueeCandidate,VectorMarqueeMode,VectorSelectionBounds,VectorSelectionPoint} from '../utils/vectorMarquee';

type Session<Id>={
  id:number;owner:SVGSVGElement;start:VectorSelectionPoint;
  screen:VectorSelectionPoint;previous:readonly Id[];
  region?:VectorSelectionBounds;mode:VectorMarqueeMode;additive:boolean;
};
type Options<Id extends string|number>={
  enabled:boolean;
  paths:readonly VectorMarqueeCandidate<Id>[];
  selected:readonly Id[];
  onSelect:(ids:Id[])=>void;
  mode?:VectorMarqueeMode;
};
function locate(e:PointerEvent<SVGSVGElement>):VectorSelectionPoint|undefined{
  const matrix=e.currentTarget.getScreenCTM();
  if(!matrix)return;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  if(Number.isFinite(p.x)&&Number.isFinite(p.y))return {x:p.x,y:p.y};
}

export function useVectorMarquee<Id extends string|number>({enabled,paths,selected,onSelect,mode}:Options<Id>){
  const session=useRef<Session<Id>|null>(null);
  const [preview,setPreview]=useState<{region:VectorSelectionBounds;mode:VectorMarqueeMode;additive:boolean}|null>(null);
  function clear(){
    const prior=session.current;
    session.current=null;setPreview(null);
    if(prior?.owner.hasPointerCapture(prior.id))prior.owner.releasePointerCapture(prior.id);
  }
  useEffect(()=>{if(!enabled)clear();},[enabled]);
  function down(e:PointerEvent<SVGSVGElement>){
    if(!enabled||session.current||e.button!==0||!e.isPrimary)return false;
    const point=locate(e);
    if(!point)return false;
    e.preventDefault();e.stopPropagation();
    e.currentTarget.focus({preventScroll:true});
    e.currentTarget.setPointerCapture(e.pointerId);
    session.current={id:e.pointerId,owner:e.currentTarget,start:point,screen:{x:e.clientX,y:e.clientY},
      previous:[...selected],mode:mode??'contains',additive:e.shiftKey};
    return true;
  }
  function sample(s:Session<Id>,e:PointerEvent<SVGSVGElement>):Session<Id>{
    const point=locate(e);
    if(!point)return s;
    const beyond=Math.hypot(e.clientX-s.screen.x,e.clientY-s.screen.y)>=VECTOR_MARQUEE_THRESHOLD_PX;
    return {...s,region:beyond?vectorMarqueeBounds(s.start,point):undefined,mode:mode??vectorMarqueeMode(s.start,point),additive:e.shiftKey};
  }
  function move(e:PointerEvent<SVGSVGElement>){
    const prior=session.current;
    if(!enabled||!prior||prior.id!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();
    const next=sample(prior,e);
    session.current=next;
    setPreview(next.region?{region:next.region,mode:next.mode,additive:next.additive}:null);
    return true;
  }
  function up(e:PointerEvent<SVGSVGElement>){
    const prior=session.current;
    if(!enabled||!prior||prior.id!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();
    const {region,mode:operation,additive}=sample(prior,e);
    clear();
    if(region)onSelect(selectVectorMarquee(paths,region,operation,prior.previous,additive));
    return true;
  }
  function cancelPointer(e:PointerEvent<SVGSVGElement>){
    if(session.current?.id!==e.pointerId)return false;
    clear();return true;
  }
  function cancel(){
    if(!session.current)return false;
    clear();return true;
  }
  function keyDown(e:KeyboardEvent<SVGSVGElement>){
    if(e.key!=='Escape'||!cancel())return false;
    e.preventDefault();e.stopPropagation();return true;
  }
  return {preview,down,move,up,cancelPointer,cancel,keyDown};
}

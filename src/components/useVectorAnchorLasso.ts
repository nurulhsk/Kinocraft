import {useEffect,useRef,useState} from 'react';
import type {KeyboardEvent,PointerEvent} from 'react';
import {appendVectorLassoSample,selectVectorAnchorsInLasso,vectorAnchorLassoPolygon,
  type VectorLassoMode,type VectorLassoPoint,type VectorLassoSample} from '../utils/vectorAnchorLasso';
type Session<Id>={id:number;owner:SVGSVGElement;samples:VectorLassoSample[];previous:readonly Id[];scope:object};
type Options<Id>={enabled:boolean;scope:object;anchors:readonly {id:Id;point:VectorLassoPoint}[];selected:readonly Id[];onSelect:(ids:Id[])=>void;onExit:()=>void};
const modeOf=(e:{altKey:boolean;shiftKey:boolean}):VectorLassoMode=>e.altKey?'subtract':e.shiftKey?'add':'replace';
function sample(e:PointerEvent<SVGSVGElement>):VectorLassoSample|undefined{
  const matrix=e.currentTarget.getScreenCTM();
  if(!matrix)return;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  return Number.isFinite(p.x)&&Number.isFinite(p.y)?{point:{x:p.x,y:p.y},screen:{x:e.clientX,y:e.clientY}}:undefined;
}
export function useVectorAnchorLasso<Id extends string|number>({enabled,scope,anchors,selected,onSelect,onExit}:Options<Id>){
  const session=useRef<Session<Id>|null>(null);
  const [preview,setPreview]=useState<{points:VectorLassoPoint[];mode:VectorLassoMode}|null>(null);
  function clear(){
    const s=session.current;
    session.current=null;setPreview(null);
    if(s?.owner.hasPointerCapture(s.id))s.owner.releasePointerCapture(s.id);
  }
  useEffect(()=>{if(!enabled||session.current?.scope!==scope)clear();},[enabled,scope]);
  function down(e:PointerEvent<SVGSVGElement>){
    if(!enabled||session.current||!e.isPrimary||e.button!==0)return false;
    const point=sample(e);
    if(!point)return false;
    e.preventDefault();e.stopPropagation();
    e.currentTarget.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId);
    session.current={id:e.pointerId,owner:e.currentTarget,samples:[point],previous:[...selected],scope};
    return true;
  }
  function move(e:PointerEvent<SVGSVGElement>){
    const s=session.current;
    if(!enabled||s?.id!==e.pointerId||s.scope!==scope)return false;
    e.preventDefault();e.stopPropagation();
    const point=sample(e);
    if(point)s.samples=appendVectorLassoSample(s.samples,point);
    setPreview({points:s.samples.map(s=>s.point),mode:modeOf(e)});
    return true;
  }
  function up(e:PointerEvent<SVGSVGElement>){
    const s=session.current;
    if(!enabled||s?.id!==e.pointerId||s.scope!==scope)return false;
    e.preventDefault();e.stopPropagation();
    const point=sample(e);
    const polygon=vectorAnchorLassoPolygon(point?appendVectorLassoSample(s.samples,point,true):s.samples);
    const mode=modeOf(e);
    clear();
    if(polygon)onSelect(selectVectorAnchorsInLasso(anchors,polygon,s.previous,mode));
    return true;
  }
  function cancelDraft(){
    if(!session.current)return false;
    clear();return true;
  }
  function cancelPointer(e:PointerEvent<SVGSVGElement>){
    return session.current?.id===e.pointerId&&cancelDraft();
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

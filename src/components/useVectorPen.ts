import {useEffect,useRef,useState} from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type {VectorNode} from '../utils/vectorForge';
import {appendVectorPenNode,beginVectorPen,MAX_PEN_ANCHORS,moveVectorPen,vectorPenNode} from '../utils/vectorPen';
import type {VectorPenGesture,VectorPenPoint} from '../utils/vectorPen';

type PenOptions = {
  enabled:boolean;
  nodes:readonly VectorNode[];
  onNodes:(nodes:VectorNode[])=>void;
  onFinish:()=>void;
  onCancel:()=>void;
  snapAnchor?:(point:VectorPenPoint,event:PointerEvent<SVGSVGElement>)=>VectorPenPoint;
};
function svgPoint(event:PointerEvent<SVGSVGElement>):VectorPenPoint|undefined{
  const matrix=event.currentTarget.getScreenCTM();
  if(!matrix)return;
  const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
  if(Number.isFinite(p.x)&&Number.isFinite(p.y))return [p.x,p.y];
}
const screenPoint=(e:PointerEvent<SVGSVGElement>):VectorPenPoint=>[e.clientX,e.clientY];

export function useVectorPen({enabled,nodes,onNodes,onFinish,onCancel,snapAnchor}:PenOptions){
  const gesture=useRef<VectorPenGesture|null>(null);
  const owner=useRef<SVGSVGElement|null>(null);
  const [preview,setPreview]=useState<VectorNode|null>(null);
  function clear(){
    const id=gesture.current?.id, svg=owner.current;
    gesture.current=null;
    owner.current=null;
    setPreview(null);
    if(id!==undefined && svg?.hasPointerCapture(id)) svg.releasePointerCapture(id);
  }
  useEffect(()=>{if(!enabled)clear();},[enabled]);
  function update(next:VectorPenGesture){
    gesture.current=next;
    setPreview(vectorPenNode(next));
  }
  function down(e:PointerEvent<SVGSVGElement>){
    if(!enabled||gesture.current||nodes.length>=MAX_PEN_ANCHORS||!e.isPrimary||e.button!==0)return;
    const p=svgPoint(e);
    if(!p)return;
    e.preventDefault();
    e.currentTarget.focus({preventScroll:true});
    e.currentTarget.setPointerCapture(e.pointerId);
    owner.current=e.currentTarget;
    update(beginVectorPen(e.pointerId,snapAnchor?.(p,e)??p,screenPoint(e)));
  }
  function move(e:PointerEvent<SVGSVGElement>){
    const current=gesture.current;
    if(!enabled||!current||current.id!==e.pointerId)return;
    const p=svgPoint(e);
    if(p)update(moveVectorPen(current,e.pointerId,p,screenPoint(e)));
  }
  function up(e:PointerEvent<SVGSVGElement>){
    const current=gesture.current;
    if(!enabled||!current||current.id!==e.pointerId)return;
    const p=svgPoint(e);
    const next=appendVectorPenNode(nodes,vectorPenNode(p?moveVectorPen(current,e.pointerId,p,screenPoint(e)):current));
    clear();
    if(next)onNodes(next);
  }
  function cancelPointer(e:PointerEvent<SVGSVGElement>){
    if(gesture.current?.id===e.pointerId)clear();
  }
  function undo(){
    if(!enabled)return;
    if(gesture.current){clear();return;}
    if(nodes.length)onNodes(nodes.slice(0,-1));
  }
  function finish(){
    if(enabled&&!gesture.current&&nodes.length>=2)onFinish();
  }
  function cancel(){
    if(!enabled)return;
    if(gesture.current){clear();return;}
    onCancel();
  }
  function keyDown(e:KeyboardEvent<SVGSVGElement>){
    if(!enabled)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel();}
    else if(e.key==='Enter'){e.preventDefault();e.stopPropagation();finish();}
    else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!e.shiftKey){
      e.preventDefault();e.stopPropagation();undo();
    }else if(e.key==='Backspace'){e.preventDefault();e.stopPropagation();undo();}
  }
  return {
    preview:enabled?preview:null,
    previewNodes:enabled&&preview?appendVectorPenNode(nodes,preview):undefined,
    finish,cancel,undo,
    down,move,up,cancelPointer,keyDown,
  };
}

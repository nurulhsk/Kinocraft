import {useEffect,useRef,useState} from 'react';
import type {PointerEvent,RefObject} from 'react';
import {
  DEFAULT_VECTOR_VIEWPORT,fitVectorViewport,panVectorViewport,vectorViewportViewBox,zoomVectorViewport,
} from '../utils/vectorViewport';
import type {VectorViewportFrame} from '../utils/vectorViewport';

type ViewOptions={
  svg:RefObject<SVGSVGElement|null>;
  enabled?:boolean;
  frame?:VectorViewportFrame;
};
type Pan={id:number;sx:number;sy:number;matrix:DOMMatrix;start:typeof DEFAULT_VECTOR_VIEWPORT};
const CENTER={x:.5,y:.5};

export function useVectorViewport({svg,enabled=true,frame}:ViewOptions) {
  const [view,setView]=useState(DEFAULT_VECTOR_VIEWPORT);
  const [hand,setHand]=useState(false);
  const [panning,setPanning]=useState(false);
  const drag=useRef<Pan|null>(null);

  function cancelDrag(){
    const current=drag.current;
    drag.current=null;setPanning(false);
    if(current&&svg.current?.hasPointerCapture(current.id))svg.current.releasePointerCapture(current.id);
  }
  function zoom(factor:number){if(enabled&&!drag.current)setView(v=>zoomVectorViewport(v,factor,CENTER));}
  function fit(){if(enabled&&!drag.current)setView(fitVectorViewport(frame));}
  function reset(){if(enabled&&!drag.current)setView({...DEFAULT_VECTOR_VIEWPORT});}
  useEffect(()=>{if(!enabled)cancelDrag();},[enabled]);

  useEffect(()=>{
    const root=svg.current;
    if(!root||!enabled)return;
    const listener=(e:WheelEvent)=>{
      // Regular wheel still scrolls the containing dialog. In Hand mode it zooms directly.
      if(!hand&&!e.ctrlKey&&!e.metaKey||drag.current)return;
      const matrix=root.getScreenCTM();
      const box=root.viewBox.baseVal;
      if(!matrix||!(box.width>0&&box.height>0))return;
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
      if(!Number.isFinite(p.x)||!Number.isFinite(p.y))return;
      const fraction={x:(p.x-box.x)/box.width,y:(p.y-box.y)/box.height};
      // Ignore pointer locations in preserveAspectRatio letterboxing.
      if(fraction.x<0||fraction.x>1||fraction.y<0||fraction.y>1)return;
      const multiplier=e.deltaMode===1?16:e.deltaMode===2?root.clientHeight:1;
      const factor=Math.exp(-Math.max(-300,Math.min(300,e.deltaY*multiplier))*0.002);
      if(!Number.isFinite(factor)||factor===1)return;
      e.preventDefault();
      setView(v=>zoomVectorViewport(v,factor,fraction));
    };
    root.addEventListener('wheel',listener,{passive:false});
    return ()=>root.removeEventListener('wheel',listener);
  },[svg,enabled,hand]);

  function down(e:PointerEvent<SVGSVGElement>){
    if(!enabled||drag.current||!e.isPrimary||!(e.button===1||(hand&&e.button===0)))return false;
    const inverse=e.currentTarget.getScreenCTM()?.inverse();
    if(!inverse||![inverse.a,inverse.b,inverse.c,inverse.d].every(Number.isFinite))return false;
    e.preventDefault();e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={id:e.pointerId,sx:e.clientX,sy:e.clientY,matrix:inverse,start:view};
    setPanning(true);
    return true;
  }
  function move(e:PointerEvent<SVGSVGElement>){
    const p=drag.current;
    if(!p||p.id!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();
    const x=e.clientX-p.sx,y=e.clientY-p.sy;
    setView(panVectorViewport(p.start,{
      x:p.matrix.a*x+p.matrix.c*y,y:p.matrix.b*x+p.matrix.d*y,
    }));
    return true;
  }
  function end(e:PointerEvent<SVGSVGElement>){
    if(drag.current?.id!==e.pointerId)return false;
    e.stopPropagation();cancelDrag();
    return true;
  }
  return {
    view,viewBox:vectorViewportViewBox(view),percent:Math.round(100000/view.size),
    hand,setHand,panning,zoom,fit,reset,down,move,end,
  };
}

import {useRef,type PointerEvent} from 'react';
type Point={x:number;y:number};
const near=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)<=6;
const position=(event:PointerEvent<SVGSVGElement>):Point=>({x:event.clientX,y:event.clientY});
function paintedHits(svg:SVGSVGElement,point:Point):number[]{
 const paths=new Set<number>();
 for(const element of svg.ownerDocument.elementsFromPoint(point.x,point.y)){
  if(!svg.contains(element)||!element.hasAttribute('data-vector-pick-paint'))continue;
  if(element instanceof SVGGeometryElement){
   const paint=getComputedStyle(element),fill=paint.fill!=='none'&&Number(paint.fillOpacity)>0,stroke=paint.stroke!=='none'&&Number(paint.strokeOpacity)>0;
   if(paint.fill!=='none'&&!fill||paint.stroke!=='none'&&!stroke){
    const matrix=element.getScreenCTM();if(!matrix)continue;
    const local=new DOMPoint(point.x,point.y).matrixTransform(matrix.inverse());
    if(!(fill&&element.isPointInFill(local))&&!(stroke&&element.isPointInStroke(local)))continue;
   }
  }
  const path=element.closest('[data-vector-canvas-path]');
  if(!path||!svg.contains(path))continue;
  const index=Number(path.getAttribute('data-vector-canvas-path'));
  if(Number.isSafeInteger(index)&&index>=0)paths.add(index);
 }
 return Array.from(paths);
}
export function useVectorCanvasPick({enabled,drawing,selected,onSelect}:{enabled:boolean;drawing:unknown;selected:number;onSelect:(index:number)=>void}){
 const press=useRef<{id:number;at:Point;drawing:unknown}|null>(null);
 const cycle=useRef<{at:Point;hits:number[];picked:number;drawing:unknown}|null>(null);
 const free=(e:PointerEvent<SVGSVGElement>)=>!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey;
 function down(e:PointerEvent<SVGSVGElement>){
  if(enabled&&e.isPrimary&&e.button===0&&free(e))press.current={id:e.pointerId,at:position(e),drawing};
 }
 function cancel(e:PointerEvent<SVGSVGElement>){if(press.current?.id===e.pointerId)press.current=null;}
 function move(e:PointerEvent<SVGSVGElement>){
  const active=press.current;
  if(active?.id===e.pointerId&&!near(active.at,position(e))){cancel(e);cycle.current=null;}
 }
 function up(e:PointerEvent<SVGSVGElement>){
  const active=press.current;
  if(!active||active.id!==e.pointerId)return;
  press.current=null;
  const at=position(e);
  if(!enabled||!near(active.at,at)||!free(e)||active.drawing!==drawing)return;
  const hits=paintedHits(e.currentTarget,at);
  if(!hits.length){cycle.current=null;return;}
  const prev=cycle.current;
  const repeats=prev&&prev.drawing===drawing&&prev.picked===selected&&near(prev.at,at)&&prev.hits.length===hits.length&&hits.every((index,i)=>index===prev.hits[i]);
  const selectedIndex=hits[repeats?(hits.indexOf(prev.picked)+1)%hits.length:0];
  cycle.current={at,hits,picked:selectedIndex,drawing};
  if(selectedIndex!==selected)onSelect(selectedIndex);
 }
 return {down,move,up,cancel};
}

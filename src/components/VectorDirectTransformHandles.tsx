import type {PointerEvent} from 'react';
import type {VectorCurveBounds,VectorDirectTransformMode} from '../utils/vectorDirectTransform';

type Props={
  bounds:VectorCurveBounds;
  /** In SVG coordinates; e.g. 1 / Math.hypot(screenCTM.a, screenCTM.b). */
  unitsPerPixel?:number;
  onStart:(event:PointerEvent,mode:VectorDirectTransformMode)=>void;
};
export function VectorDirectTransformHandles({bounds,unitsPerPixel=1,onStart}:Props){
  const {left,right,top,bottom}=bounds;
  const u=Number.isFinite(unitsPerPixel)&&unitsPerPixel>0?unitsPerPixel:1;
  const xm=(left+right)/2,ym=(top+bottom)/2;
  // Padding stops four handles collapsing into one on horizontal/vertical open paths.
  const x0=Math.min(left,xm-10*u),x1=Math.max(right,xm+10*u);
  const y0=Math.min(top,ym-10*u),y1=Math.max(bottom,ym+10*u);
  const r=5*u,ry=y0-22*u;
  return <g data-vector-transform-handles>
    <title>Direct transform handles. Use the Transform panel for exact keyboard input.</title>
    <rect x={x0} y={y0} width={x1-x0} height={y1-y0} stroke="#a8bffc" fill="none" strokeDasharray="4 3"
      pointerEvents="none" vectorEffect="non-scaling-stroke"/>
    <line x1={xm} y1={y0} x2={xm} y2={ry} stroke="#a8bffc" pointerEvents="none" vectorEffect="non-scaling-stroke"/>
    <circle cx={xm} cy={ry} r={r} fill="#242d43" stroke="#a8bffc" vectorEffect="non-scaling-stroke"
      className="cursor-grab" data-vector-transform-handle="rotate" onPointerDown={e=>onStart(e,'rotate')}/>
    {[[x0,y0],[x1,y0],[x1,y1],[x0,y1]].map(([x,y],i)=><rect key={i}
       x={x-r} y={y-r} width={r*2} height={r*2} fill="#242d43" stroke="#a8bffc" vectorEffect="non-scaling-stroke"
       className={i%2?'cursor-nesw-resize':'cursor-nwse-resize'} data-vector-transform-handle="scale"
       onPointerDown={e=>onStart(e,'scale')}/>)}
  </g>;
}

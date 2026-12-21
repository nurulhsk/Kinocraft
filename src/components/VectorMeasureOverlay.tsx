import {describeVectorMeasurement,type VectorMeasurement,type VectorMeasurePoint} from '../utils/vectorMeasure';

type Props={from?:VectorMeasurePoint;to?:VectorMeasurePoint;keyboard?:VectorMeasurePoint;preview?:boolean;unitsPerPixel?:number};
export function VectorMeasureOverlay({from,to,keyboard,preview=false,unitsPerPixel=1}:Props){
  if(!from&&!keyboard)return null;
  const u=Number.isFinite(unitsPerPixel)&&unitsPerPixel>0?unitsPerPixel:1;
  const color='#ffe1a1';
  return <g aria-hidden="true" pointerEvents="none" data-vector-measure-overlay>
    {from&&to&&<line x1={from.x} y1={from.y} x2={to.x} y2={to.y}
      stroke={color} opacity={preview ? .75 : 1} strokeWidth="1.5" strokeDasharray="6 4" vectorEffect="non-scaling-stroke"/>}
    {[from,to].map((point,i)=>point&&<circle key={i} cx={point.x} cy={point.y} r={4*u} fill="#2c2533"
      stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>)}
    {keyboard&&<path d={`M ${keyboard.x-5*u} ${keyboard.y} h ${10*u} M ${keyboard.x} ${keyboard.y-5*u} v ${10*u}`}
      fill="none" stroke={color} strokeWidth="1" vectorEffect="non-scaling-stroke"/>}
  </g>;
}

export function VectorMeasureReadout({measurement,preview,onReset}:{
  measurement?:VectorMeasurement;preview?:boolean;onReset:()=>void;
}){
  return <div className="space-y-1.5 text-sm">
    <p>Pick two points. Near a visible anchor, its exact coordinates are used; hold Alt for a free point. Angles increase clockwise. Keyboard: arrows move the crosshair; Enter sets a point; Escape clears.</p>
    {measurement&&<div className="flex flex-wrap gap-2 items-center">
      <output aria-live={preview?'off':'polite'}>
        {preview?'Preview: ':''}{describeVectorMeasurement(measurement)}
        {measurement.from.anchorLabel&&` From: ${measurement.from.anchorLabel}.`}
        {measurement.to.anchorLabel&&` To: ${measurement.to.anchorLabel}.`}
      </output>
      <button type="button" className="rounded border border-white/20 px-2 py-1" onClick={onReset}>Clear measurement</button>
    </div>}
  </div>;
}

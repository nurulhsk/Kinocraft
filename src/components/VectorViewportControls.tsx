import {
  VECTOR_ARTBOARD_SIZE,VECTOR_VIEWPORT_MIN_SIZE,VECTOR_VIEWPORT_MAX_SIZE,type VectorViewport,
} from '../utils/vectorViewport';

type Props={
  view:VectorViewport;hand:boolean;disabled?:boolean;
  onHand:(value:boolean)=>void;onZoom:(factor:number)=>void;onFit:()=>void;onReset:()=>void;
};
const button='rounded border border-white/20 px-2 py-1 disabled:opacity-50 aria-pressed:bg-white/20';
const STEP=Math.SQRT2;
export function VectorViewportControls({view,hand,disabled,onHand,onZoom,onFit,onReset}:Props){
  return <div role="group" aria-label="Canvas view controls" className="flex flex-wrap items-center gap-1 text-sm">
    <button type="button" className={button} disabled={disabled} aria-pressed={hand} onClick={()=>onHand(!hand)}>Hand</button>
    <button type="button" className={button} disabled={disabled||view.size>=VECTOR_VIEWPORT_MAX_SIZE} aria-label="Zoom out" onClick={()=>onZoom(1/STEP)}>−</button>
    <output aria-label="Zoom percentage">{Math.round(VECTOR_ARTBOARD_SIZE/view.size*100)}%</output>
    <button type="button" className={button} disabled={disabled||view.size<=VECTOR_VIEWPORT_MIN_SIZE} aria-label="Zoom in" onClick={()=>onZoom(STEP)}>+</button>
    <button type="button" className={button} disabled={disabled} onClick={onFit}>Fit</button>
    <button type="button" className={button} disabled={disabled} onClick={onReset} aria-label="Reset canvas view">Reset</button>
  </div>;
}

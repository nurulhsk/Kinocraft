import {makeVectorPrimitive,type VectorPrimitiveStyle} from './vectorPrimitives';
import type {VectorPath} from './vectorForge';
export type ShapeDragPoint={x:number;y:number};
export type ShapeDragMode='rectangle'|'ellipse';
export type ShapeDragModifiers={square:boolean;center:boolean};
export type ShapeDragBox={x:number;y:number;width:number;height:number};
export const SHAPE_DRAG_SCREEN_MIN=4;
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));

export function vectorShapeDragBox(
  start:ShapeDragPoint,end:ShapeDragPoint,{square,center}:ShapeDragModifiers,board=1000,
):ShapeDragBox|undefined {
  if(![start.x,start.y,end.x,end.y,board].every(Number.isFinite)||board<1)return;
  const ax=clamp(start.x,0,board),ay=clamp(start.y,0,board);
  const signX=end.x<ax?-1:1,signY=end.y<ay?-1:1;
  const maxX=center?Math.min(ax,board-ax):signX<0?ax:board-ax;
  const maxY=center?Math.min(ay,board-ay):signY<0?ay:board-ay;
  let halfX=Math.min(Math.abs(end.x-ax),maxX),halfY=Math.min(Math.abs(end.y-ay),maxY);
  if(square)halfX=halfY=Math.min(Math.max(Math.abs(end.x-ax),Math.abs(end.y-ay)),maxX,maxY);
  const width=halfX*(center?2:1),height=halfY*(center?2:1);
  if(width<1||height<1)return;
  return {x:center||signX<0?ax-halfX:ax,y:center||signY<0?ay-halfY:ay,width,height};
}

export function vectorDraggedShape(
  mode:ShapeDragMode,start:ShapeDragPoint,end:ShapeDragPoint,modifiers:ShapeDragModifiers,
  options:{screenDistance?:number;style?:VectorPrimitiveStyle;radius?:number}={},
):VectorPath|undefined {
  if(options.screenDistance!==undefined&&
    (!Number.isFinite(options.screenDistance)||options.screenDistance<SHAPE_DRAG_SCREEN_MIN))return;
  const box=vectorShapeDragBox(start,end,modifiers);
  if(!box)return;
  if(mode==='rectangle'){
    const suggestedRadius=options.radius??0;
    const radius=Number.isFinite(suggestedRadius)?clamp(suggestedRadius,0,Math.min(box.width,box.height)/2):0;
    return makeVectorPrimitive({...box,kind:mode,radius},options.style);
  }
  return makeVectorPrimitive({...box,kind:mode},options.style);
}

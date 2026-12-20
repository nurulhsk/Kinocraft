export type VectorViewport={x:number;y:number;size:number};
export type VectorViewportPoint={x:number;y:number};
export type VectorViewportFrame={x:number;y:number;width:number;height:number};
export const VECTOR_ARTBOARD_SIZE=1000;
export const VECTOR_VIEWPORT_MIN_SIZE=125;
export const VECTOR_VIEWPORT_MAX_SIZE=2000;
export const DEFAULT_VECTOR_VIEWPORT:VectorViewport={x:0,y:0,size:VECTOR_ARTBOARD_SIZE};
const clamp=(x:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,x));
const valid=(...values:number[])=>values.every(Number.isFinite);

/** Keep at least one fifth of the smaller of screen/artboard across either axis. */
export function constrainVectorViewport(view:VectorViewport):VectorViewport {
  if(!valid(view.x,view.y,view.size)||view.size<=0)return {...DEFAULT_VECTOR_VIEWPORT};
  const size=clamp(view.size,VECTOR_VIEWPORT_MIN_SIZE,VECTOR_VIEWPORT_MAX_SIZE);
  const overlap=Math.min(size,VECTOR_ARTBOARD_SIZE)*.2;
  return {
    size,
    x:clamp(view.x,overlap-size,VECTOR_ARTBOARD_SIZE-overlap),
    y:clamp(view.y,overlap-size,VECTOR_ARTBOARD_SIZE-overlap),
  };
}

/** Keep the point at viewport fraction (0 = near edge, 1 = far edge) under the cursor,
 * unless the artboard visibility constraint would be violated. */
export function zoomVectorViewport(view:VectorViewport,factor:number,fraction:VectorViewportPoint):VectorViewport {
  if(!valid(factor,fraction.x,fraction.y)||factor<=0)return view;
  const size=clamp(view.size/factor,VECTOR_VIEWPORT_MIN_SIZE,VECTOR_VIEWPORT_MAX_SIZE);
  if(size===view.size)return view;
  const fx=clamp(fraction.x,0,1),fy=clamp(fraction.y,0,1);
  return constrainVectorViewport({x:view.x+(view.size-size)*fx,y:view.y+(view.size-size)*fy,size});
}

/** A drag to the right/down moves the artwork in that direction. */
export function panVectorViewport(view:VectorViewport,delta:VectorViewportPoint):VectorViewport {
  if(!valid(delta.x,delta.y))return view;
  return constrainVectorViewport({x:view.x-delta.x,y:view.y-delta.y,size:view.size});
}

/** Fit a visible artboard frame in the square viewBox, with configurable surrounding margin. */
export function fitVectorViewport(frame?:VectorViewportFrame,margin=0):VectorViewport {
  if(!frame||!valid(frame.x,frame.y,frame.width,frame.height,margin)||frame.width<=0||frame.height<=0||margin<0)
    return {...DEFAULT_VECTOR_VIEWPORT};
  const size=clamp(Math.max(frame.width,frame.height)+2*margin,VECTOR_VIEWPORT_MIN_SIZE,VECTOR_VIEWPORT_MAX_SIZE);
  return constrainVectorViewport({
    x:frame.x+frame.width/2-size/2,
    y:frame.y+frame.height/2-size/2,
    size,
  });
}

export function vectorViewportViewBox({x,y,size}:VectorViewport):string {
  return `${x} ${y} ${size} ${size}`;
}

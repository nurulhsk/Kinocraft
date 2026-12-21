export type VectorMeasurePoint={x:number;y:number;anchorLabel?:string};
export type VectorMeasurement={from:VectorMeasurePoint;to:VectorMeasurePoint;dx:number;dy:number;distance:number;angle:number|null};
const zero=(value:number)=>Object.is(value,-0)?0:value;
/** Angle is signed from the right-going x-axis, clockwise-positive in SVG y-down coordinates. */
export function vectorMeasurement(from:VectorMeasurePoint,to:VectorMeasurePoint):VectorMeasurement|undefined{
  if(![from.x,from.y,to.x,to.y].every(Number.isFinite))return;
  const dx=zero(to.x-from.x),dy=zero(to.y-from.y),distance=Math.hypot(dx,dy);
  if(!Number.isFinite(distance))return;
  return {from,to,dx,dy,distance,angle:distance===0?null:Math.atan2(dy,dx)*180/Math.PI};
}
const format=(n:number)=>new Intl.NumberFormat('en',{maximumFractionDigits:3,useGrouping:false}).format(Math.abs(n)<.0005?0:n);
export function describeVectorMeasurement(m:VectorMeasurement):string{
  return `Distance ${format(m.distance)} units; angle ${m.angle===null?'undefined':format(m.angle)+'°'}; ΔX ${format(m.dx)}, ΔY ${format(m.dy)}.`;
}

type MeasureScreenMatrix={a:number;b:number;c:number;d:number};
/** Nearest complete anchor in screen distance, never independently snaps two coordinates. */
export function snapVectorMeasurePoint(
  point:VectorMeasurePoint,anchors:readonly VectorMeasurePoint[],matrix:MeasureScreenMatrix,tolerancePx=8,
):VectorMeasurePoint{
  const {a,b,c,d}=matrix;
  if(![a,b,c,d,tolerancePx].every(Number.isFinite)||a*d-b*c===0||tolerancePx<0)return point;
  let closest=point,best=Infinity;
  for(const anchor of anchors){
    const dx=anchor.x-point.x,dy=anchor.y-point.y,distance=Math.hypot(a*dx+c*dy,b*dx+d*dy);
    if(distance<=tolerancePx&&distance<best){closest=anchor;best=distance;}
  }
  return closest;
}

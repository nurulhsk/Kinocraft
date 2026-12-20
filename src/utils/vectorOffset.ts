export type OffsetPoint = Readonly<{ x: number; y: number }>;
export interface VectorOffsetOptions {
  join?: 'miter' | 'bevel';
  /** Maximum miter length as a multiple of offset distance. Exterior over-limit joins bevel. */
  miterLimit?: number;
}

const MAX_INPUT = 64;
const COORDINATE_CAP = 100_000;
const OFFSET_CAP = 10_000;
const EPS = 1e-8;
const CROSS_EPS = 1e-10;
const delta = (p:OffsetPoint,q:OffsetPoint)=>({x:p.x-q.x,y:p.y-q.y});
const cross = (a:OffsetPoint,b:OffsetPoint)=>a.x*b.y-a.y*b.x;
const dot = (a:OffsetPoint,b:OffsetPoint)=>a.x*b.x+a.y*b.y;
const distance = (a:OffsetPoint,b:OffsetPoint)=>Math.hypot(a.x-b.x,a.y-b.y);
function areaTwice(p:readonly OffsetPoint[]):number {
  let total=0;
  for(let i=1;i+1<p.length;i++) total+=cross(delta(p[i],p[0]),delta(p[i+1],p[0]));
  return total;
}
function orientation(a:OffsetPoint,b:OffsetPoint,p:OffsetPoint): number {
  const c=cross(delta(b,a),delta(p,a))/distance(a,b);
  return c > EPS ? 1 : c < -EPS ? -1 : 0;
}
function touches(a:OffsetPoint,b:OffsetPoint,c:OffsetPoint,d:OffsetPoint):boolean {
  return !(Math.max(a.x,b.x)+EPS<Math.min(c.x,d.x) || Math.max(c.x,d.x)+EPS<Math.min(a.x,b.x) ||
    Math.max(a.y,b.y)+EPS<Math.min(c.y,d.y) || Math.max(c.y,d.y)+EPS<Math.min(a.y,b.y)) &&
    orientation(a,b,c)*orientation(a,b,d)<=0 && orientation(c,d,a)*orientation(c,d,b)<=0;
}
function validateRing(p:readonly OffsetPoint[],description:string):void {
  if(p.length<3 || Math.abs(areaTwice(p))<=EPS) throw new Error(`${description} collapses or has no area.`);
  if(p.some(v=>!Number.isFinite(v.x)||!Number.isFinite(v.y)||Math.max(Math.abs(v.x),Math.abs(v.y))>COORDINATE_CAP)) {
    throw new Error(`${description} is outside the supported coordinate range.`);
  }
  for(let i=0;i<p.length;i++) {
    const a=p[i],b=p[(i+1)%p.length],c=p[(i+2)%p.length];
    if(distance(a,b)<=EPS || (orientation(a,b,c)===0 && dot(delta(b,a),delta(c,b))<0)) {
      throw new Error(`${description} has a collapsed or reversed edge.`);
    }
    for(let j=i+2;j<p.length;j++){
      if(i===0 && j===p.length-1) continue;
      if(touches(a,b,p[j],p[(j+1)%p.length])) throw new Error(`${description} crosses or touches itself.`);
    }
  }
}
function inside(p:readonly OffsetPoint[],point:OffsetPoint):boolean {
  let found=false;
  for(let i=0,j=p.length-1;i<p.length;j=i++) {
    const a=p[i],b=p[j];
    if((a.y>point.y)!==(b.y>point.y) && point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x) found=!found;
  }
  return found;
}

/**
 * Offset one simple closed straight-edge ring. Positive distance expands, negative insets.
 * Output is CCW and closes implicitly. Collinear straight-through vertices are supported.
 * Bevel bounds exterior corners, and miter overflows bevel exterior corners; a non-exterior
 * intersection on an overlong miter is rejected rather than guessed. Self-crossing offsets,
 * disappearing edges, split/merge operations and complete collapse are rejected atomically.
 * This is not SVG stroke expansion: the result is one editable fill boundary.
 */
export function offsetVectorPolygon(
  polygon:readonly OffsetPoint[],offset:number,options:VectorOffsetOptions={},
): OffsetPoint[] {
  if(polygon.length<3 || polygon.length>MAX_INPUT+1) throw new RangeError('Expected 3–64 polygon vertices.');
  if(!Number.isFinite(offset) || Math.abs(offset)>OFFSET_CAP) throw new RangeError('Offset is outside the supported range.');
  const join=options.join??'miter', limit=options.miterLimit??4;
  if((join!=='miter'&&join!=='bevel') || !Number.isFinite(limit) || limit<1 || limit>20) {
    throw new RangeError('Use a miter limit from 1 to 20 and a miter or bevel join.');
  }
  const ring=polygon.map(({x,y})=>({x,y}));
  if(distance(ring[0],ring[ring.length-1])<=EPS) ring.pop();
  if(ring.length>MAX_INPUT) throw new RangeError('Expected 3–64 polygon vertices.');
  validateRing(ring,'Original polygon');
  if(areaTwice(ring)<0) ring.reverse();
  if(Math.abs(offset)<=EPS) return ring;
  const unit=ring.map((p,i)=>{
    const d=delta(ring[(i+1)%ring.length],p);
    const length=Math.hypot(d.x,d.y);
    return {x:d.x/length,y:d.y/length};
  });
  const anchors=ring.map((p,i)=>{
    const incoming=unit[(i+ring.length-1)%ring.length], outgoing=unit[i];
    const a={x:p.x+incoming.y*offset,y:p.y-incoming.x*offset};
    const b={x:p.x+outgoing.y*offset,y:p.y-outgoing.x*offset};
    const determinant=cross(incoming,outgoing);
    if(Math.abs(determinant)<=CROSS_EPS){
      if(dot(incoming,outgoing)<=0) throw new Error('Offset cannot resolve a nearly reversing corner.');
      return [a] as const;
    }
    const t=cross(delta(b,a),outgoing)/determinant;
    const m={x:a.x+incoming.x*t,y:a.y+incoming.y*t};
    const isExterior=determinant*offset>0;
    const overLimit=distance(m,p)>Math.abs(offset)*limit+EPS;
    if(isExterior&&(join==='bevel'||overLimit)) return [a,b] as const;
    if(overLimit) throw new Error('A tight inner corner exceeds the miter limit. Try a higher limit or simplify the shape.');
    return [m] as const;
  });
  // A ring can reappear after collapsing (e.g. a square inset beyond its center).
  // Require the surviving portion of each original edge to keep its traversal direction.
  for(let i=0;i<anchors.length;i++){
    const start=anchors[i][anchors[i].length-1],end=anchors[(i+1)%anchors.length][0];
    if(dot(delta(end,start),unit[i])<=EPS) throw new Error('Offset collapses or reverses an edge. Try a smaller distance.');
  }
  const result=anchors.flatMap(a=>Array.from(a));
  validateRing(result,'Offset polygon');
  if(areaTwice(result)<=EPS) throw new Error('Offset reverses the polygon winding.');
  for(let i=0;i<ring.length;i++) for(let j=0;j<result.length;j++){
    if(touches(ring[i],ring[(i+1)%ring.length],result[j],result[(j+1)%result.length])) {
      throw new Error('Offset meets the original boundary. Try a smaller distance.');
    }
  }
  if(offset>0 ? !inside(result,ring[0]) : !inside(ring,result[0])) {
    throw new Error('Offset does not keep the expected containment. Try a smaller distance.');
  }
  return result;
}

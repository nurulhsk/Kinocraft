export type SimplifiableNode = Readonly<{x:number;y:number;in?:unknown;out?:unknown}>;
type XY = Pick<SimplifiableNode,'x'|'y'>;
export interface VectorPathSimplifyOptions {
  closed: boolean;
  /** Error in the path's own coordinate units. */
  tolerance: number;
  /** Preserve an original anchor at or above this change in direction (0–180 degrees, default 35). */
  preserveCornerDegrees?: number;
  preserveIndices?: readonly number[];
}

const EPS=1e-8;
const MAX_NODES=48;
const MAX_COORD=100_000;
const MAX_TOLERANCE=10_000;
const sub=(a:XY,b:XY)=>({x:a.x-b.x,y:a.y-b.y});
const dot=(a:XY,b:XY)=>a.x*b.x+a.y*b.y;
const cross=(a:XY,b:XY)=>a.x*b.y-a.y*b.x;
const length=(a:XY)=>Math.hypot(a.x,a.y);
const sign=(val:number)=>val>EPS?1:val< -EPS?-1:0;
function area(points:readonly XY[]) {
  let twice=0;
  for(let i=1;i+1<points.length;i++) twice+=cross(sub(points[i],points[0]),sub(points[i+1],points[0]));
  return twice/2;
}
function orientation(a:XY,b:XY,c:XY) {
  const edge=sub(b,a);
  return sign(cross(edge,sub(c,a))/length(edge));
}
function intersects(a:XY,b:XY,c:XY,d:XY) {
  if(Math.max(a.x,b.x)+EPS<Math.min(c.x,d.x)||Math.max(c.x,d.x)+EPS<Math.min(a.x,b.x)||
    Math.max(a.y,b.y)+EPS<Math.min(c.y,d.y)||Math.max(c.y,d.y)+EPS<Math.min(a.y,b.y)) return false;
  return orientation(a,b,c)*orientation(a,b,d)<=0 && orientation(c,d,a)*orientation(c,d,b)<=0;
}
function simple(points:readonly XY[],closed:boolean):boolean {
  const n=points.length;
  const edges=n-Number(!closed);
  for(let i=0;i<edges;i++){
    const a=points[i],b=points[(i+1)%n],ab=sub(b,a);
    if(length(ab)<=EPS) return false;
    if(closed||i+1<edges) {
      const c=points[(i+2)%n];
      if(orientation(a,b,c)===0&&dot(ab,sub(c,b))<=0) return false;
    }
    for(let j=i+2;j<edges;j++){
      if(closed&&i===0&&j===edges-1) continue;
      if(intersects(a,b,points[j],points[(j+1)%n])) return false;
    }
  }
  return true;
}
function chainError(input:readonly XY[],from:number,to:number):number {
  const origin=input[from], edge=sub(input[to],origin), len=length(edge);
  if(len<=EPS) return Infinity;
  const axis={x:edge.x/len,y:edge.y/len};
  let last=0, maxDeviation=0;
  for(let i=(from+1)%input.length;i!==to;i=(i+1)%input.length){
    const relative=sub(input[i],origin);
    const projection=dot(relative,axis);
    // A monotone correspondence between original chain and shortcut bounds error
    // in both directions. Refuse shortcuts that would erase a reversal/loop.
    if(projection<last-EPS || projection>len+EPS) return Infinity;
    last=projection;
    maxDeviation=Math.max(maxDeviation,Math.hypot(cross(axis,relative),
      projection<0?-projection:projection>len?projection-len:0));
  }
  return maxDeviation;
}

/**
 * Removes straight-line anchors only. Every shortcut is checked against all corresponding
 * original anchors (never just the previously simplified geometry), avoids crossings and
 * preserves closed sign/area nondegeneracy. Kept nodes are copied without moving them;
 * the return gives original indices for selection mapping. No smoothing or curve conversion.
 */
export function simplifyVectorPath<T extends SimplifiableNode>(
  input:readonly T[],options:VectorPathSimplifyOptions,
):{nodes:T[]; keptIndices:number[]; removedCount:number; maxDeviation:number} {
  const {closed,tolerance,preserveCornerDegrees=35,preserveIndices=[]}=options;
  const minimum=closed?3:2;
  if(typeof closed!=='boolean'||input.length<minimum||input.length>MAX_NODES) throw new RangeError('Invalid editable path node count.');
  if(!Number.isFinite(tolerance)||tolerance<0||tolerance>MAX_TOLERANCE||
     !Number.isFinite(preserveCornerDegrees)||preserveCornerDegrees<0||preserveCornerDegrees>180) {
    throw new RangeError('Use a nonnegative tolerance and a corner angle from 0 to 180.');
  }
  if(input.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.max(Math.abs(p.x),Math.abs(p.y))>MAX_COORD)){
    throw new RangeError('Path coordinates are outside the supported range.');
  }
  if(input.some(p=>p.in!=null||p.out!=null)) throw new Error('Simplify currently supports straight edges only. Bézier handles are left untouched.');
  if(!simple(input,closed)) throw new Error('The path overlaps itself, doubles back, or has a zero-length edge.');
  const winding=closed?sign(area(input)):0;
  if(closed&&!winding) throw new Error('Closed path must enclose an area.');
  const protectedIndices=new Set(preserveIndices);
  for(const i of protectedIndices) if(!Number.isInteger(i)||i<0||i>=input.length) throw new RangeError('Invalid protected anchor index.');
  if(!closed){protectedIndices.add(0);protectedIndices.add(input.length-1);}
  if(closed)protectedIndices.add(0); // Keep the closed path's anchor origin stable.
  for(let i=0;i<input.length;i++){
    if(!closed&&(i===0||i===input.length-1)) continue;
    const a=sub(input[i],input[(i+input.length-1)%input.length]),b=sub(input[(i+1)%input.length],input[i]);
    if(Math.atan2(Math.abs(cross(a,b)),dot(a,b))*180/Math.PI>=preserveCornerDegrees) protectedIndices.add(i);
  }
  let keptIndices=input.map((_,i)=>i);
  while(keptIndices.length>minimum){
    let selected: number[] | undefined;
    let selectedError=Infinity;
    for(let i=0;i<keptIndices.length;i++){
      if(protectedIndices.has(keptIndices[i])) continue;
      const prev=keptIndices[(i+keptIndices.length-1)%keptIndices.length];
      const next=keptIndices[(i+1)%keptIndices.length];
      const error=chainError(input,prev,next);
      if(error>tolerance || error>=selectedError) continue;
      const trial=keptIndices.filter((_,j)=>j!==i);
      const polygon=trial.map(j=>input[j]);
      if(!simple(polygon,closed)||(closed&&sign(area(polygon))!==winding)) continue;
      selected=trial;
      selectedError=error;
    }
    if(!selected)break;
    keptIndices=selected;
  }
  let maxDeviation=0;
  for(let i=0;i<keptIndices.length-Number(!closed);i++){
    maxDeviation=Math.max(maxDeviation,chainError(input,keptIndices[i],keptIndices[(i+1)%keptIndices.length]));
  }
  return {nodes:keptIndices.map(i=>({...input[i]})),keptIndices,removedCount:input.length-keptIndices.length,maxDeviation};
}

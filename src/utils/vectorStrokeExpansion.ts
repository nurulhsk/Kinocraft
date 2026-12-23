import type { VectorNode, VectorPath } from './vectorForge';
import { MAX_VECTOR_COMPOUND_NODES, MAX_VECTOR_CONTOURS } from './vectorForge';
import { offsetVectorPolygon } from './vectorOffset';
import { makeStrokePanel, normalizeDash, outlineCentreline, polylineLength, type Pt } from './vectorStrokeStudio';

/** Bounded editable stroke expansion. Curves and circular joins/caps become
 * polygonal outlines, never falsely advertised as exact cubic geometry. */
export const STROKE_CENTRELINE_TOLERANCE = .35;
export const STROKE_OUTLINE_SIMPLIFY_TOLERANCE = .75;
const MAX_STATIONS = 256, MAX_RAW_RING = 512, EPS = 1e-7;
const point=(n:VectorNode):Pt=>[n.x,n.y];
const distance=(a:Pt,b:Pt)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const mid=(a:Pt,b:Pt):Pt=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
function distanceToSegment(p:Pt,a:Pt,b:Pt):number {
  const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;
  const t=l>0?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l)):0;
  return Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t);
}
function flatten(path:VectorPath):Pt[] {
  const out:Pt[]=[point(path.nodes[0])];
  const push=(p:Pt)=>{
    if(distance(out.at(-1)!,p)<=EPS)throw Error('The stroke has a collapsed segment or cusp.');
    if(out.length>=MAX_STATIONS)throw Error('The curved stroke exceeds the bounded geometry budget. Simplify the path.');
    out.push(p);
  };
  const cubic=(a:Pt,b:Pt,c:Pt,d:Pt,depth=0):void=>{
    // Finite chord distance (not infinite line) also catches a control
    // polygon overshooting either endpoint, including collinear reversals.
    if(distanceToSegment(b,a,d)<=STROKE_CENTRELINE_TOLERANCE &&
       distanceToSegment(c,a,d)<=STROKE_CENTRELINE_TOLERANCE &&
       distance(a,b)+distance(b,c)+distance(c,d)-distance(a,d)<=STROKE_CENTRELINE_TOLERANCE*2){
      push(d);return;
    }
    if(depth>=12)throw Error('The curve cannot be outlined within the editable accuracy budget.');
    const ab=mid(a,b),bc=mid(b,c),cd=mid(c,d);
    const abc=mid(ab,bc),bcd=mid(bc,cd),centre=mid(abc,bcd);
    cubic(a,ab,abc,centre,depth+1);cubic(centre,bcd,cd,d,depth+1);
  };
  for(let i=0;i<path.nodes.length-(path.closed?0:1);i++){
    const a=path.nodes[i],b=path.nodes[(i+1)%path.nodes.length];
    if(!a.out&&!b.in)push(point(b));else cubic(point(a),a.out??point(a),b.in??point(b),point(b));
  }
  if(path.closed)out.pop(); // the last segment explicitly returns to start
  return out;
}
const orientation=(a:Pt,b:Pt,c:Pt)=>{
  const d=((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/Math.max(EPS,distance(a,b));
  return d>EPS?1:d<-EPS?-1:0;
};
function touch(a:Pt,b:Pt,c:Pt,d:Pt):boolean{
  if(Math.max(a[0],b[0])+EPS<Math.min(c[0],d[0])||Math.max(c[0],d[0])+EPS<Math.min(a[0],b[0])||
     Math.max(a[1],b[1])+EPS<Math.min(c[1],d[1])||Math.max(c[1],d[1])+EPS<Math.min(a[1],b[1]))return false;
  return orientation(a,b,c)*orientation(a,b,d)<=0&&orientation(c,d,a)*orientation(c,d,b)<=0;
}
function simpleRing(ring:Pt[]):void {
  if(ring.length<3||ring.length>MAX_RAW_RING)throw Error('Stroke outline exceeds the bounded contour budget.');
  if(ring.some(p=>!p.every(Number.isFinite)||p.some(v=>v<0||v>1000)))throw Error('The outline falls outside the editable artboard.');
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length];
    if(distance(a,b)<=EPS)throw Error('The outline has a collapsed edge.');
    for(let j=i+2;j<ring.length;j++){
      if(i===0&&j===ring.length-1)continue;
      if(touch(a,b,ring[j],ring[(j+1)%ring.length]))throw Error('The stroke outline crosses or touches itself. Narrow or simplify the stroke.');
    }
  }
}
function rdp(pts:Pt[]):Pt[]{
  if(pts.length<=2)return pts;
  let index=-1,dist=STROKE_OUTLINE_SIMPLIFY_TOLERANCE;
  for(let i=1;i<pts.length-1;i++){
    const d=distanceToSegment(pts[i],pts[0],pts.at(-1)!);
    if(d>dist){dist=d;index=i;}
  }
  if(index<0)return [pts[0],pts.at(-1)!];
  return [...rdp(pts.slice(0,index+1)).slice(0,-1),...rdp(pts.slice(index))];
}
function editableRing(raw:VectorNode[]):VectorNode[]{
  const ring=raw.map(point);simpleRing(ring);
  // Split at two far-separated anchors to simplify closed rings without
  // letting a coincident start/end accidentally collapse the contour.
  let far=1;for(let i=2;i<ring.length;i++)if(distance(ring[0],ring[i])>distance(ring[0],ring[far]))far=i;
  const simplified=ring.length<=48?ring:
    [...rdp(ring.slice(0,far+1)).slice(0,-1),...rdp([...ring.slice(far),ring[0]]).slice(0,-1)];
  if(simplified.length<3||simplified.length>48)throw Error('The outline exceeds the editable 48-anchor limit at the stated accuracy.');
  simpleRing(simplified);
  // Existing polygon validator checks area, reverse/collapsed edges and
  // self crossings; its zero offset also normalizes winding. Same winding
  // is important for overlapping round/square dash caps with nonzero fill.
  return offsetVectorPolygon(simplified.map(([x,y])=>({x,y})),0);
}
function inside(ring:Pt[],p:Pt):boolean{
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
function requireNested(outer:Pt[],inner:Pt[]):void {
  if(inner.some(p=>!inside(outer,p)))throw Error('The inner stroke contour has collapsed; narrow the stroke.');
  for(let i=0;i<outer.length;i++)for(let j=0;j<inner.length;j++)
    if(touch(outer[i],outer[(i+1)%outer.length],inner[j],inner[(j+1)%inner.length]))throw Error('The inner and outer stroke boundaries touch. Narrow the stroke.');
}
/** Expands a supported advanced single stroke with all real contours in
 * native editable path geometry. Any topology/accuracy/anchor limit fails
 * atomically; the caller retains the original graphic. */
export function expandAdvancedVectorStroke(path:VectorPath):{nodes:VectorNode[];contours?:VectorNode[][];fillRule?:'evenodd'|'nonzero'}{
  if(path.closed&&path.strokeStyle?.dash?.length)throw Error('Closed dashed strokes require seam-aware expansion; keep the original stroke for now.');
  const centreline=flatten(path);
  if(path.closed){
    simpleRing(centreline);
    // Conservatively reject an inner rail that crosses a tight sampled
    // curvature radius (e.g. a circle smaller than half the stroke).
    if(path.nodes.some(n=>n.in||n.out))for(let i=0;i<centreline.length;i++){
      const a=centreline[(i+centreline.length-1)%centreline.length],b=centreline[i],c=centreline[(i+1)%centreline.length];
      const twice=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]));
      const radius=twice>EPS?distance(a,b)*distance(b,c)*distance(c,a)/(2*twice):Infinity;
      if(radius<=path.width/2+STROKE_CENTRELINE_TOLERANCE)throw Error('The inner stroke contour would collapse at a tight curve. Narrow the stroke.');
    }
  }
  const style=path.strokeStyle, dash=normalizeDash(style?.dash??[]);
  if(dash.length){
    const period=dash.reduce((n,v)=>n+v,0),len=polylineLength(centreline,path.closed);
    // Pre-bound the work instead of letting a tiny dash period allocate
    // hundreds of contours. Exact output count is validated below.
    if(!Number.isFinite(period)||period<=EPS||(Math.ceil(len/period)+2)*dash.length/2>64)
      throw Error('The dash pattern exceeds the editable contour budget.');
  }
  const panel=makeStrokePanel({weight:path.width,cap:style?.cap??'round',join:style?.join??'round',
    miterLimit:style?.miterLimit??4,dash,dashOffset:style?.dashOffset??0,align:'centre'});
  const raw=outlineCentreline(centreline,panel,path.closed,true);
  if(!raw.length)throw Error('The stroke has no visible filled outline. The drawing was not changed.');
  if(raw.length>MAX_VECTOR_CONTOURS)throw Error('The stroke exceeds the eight editable contour limit.');
  if(path.closed){
    if(raw.length!==2)throw Error('The closed stroke does not retain a valid editable hole.');
    requireNested(raw[0].map(point),raw[1].map(point));
  }
  const rings=raw.map(editableRing);
  if(rings.reduce((n,r)=>n+r.length,0)>MAX_VECTOR_COMPOUND_NODES)throw Error('Stroke outline exceeds the compound editable anchor budget.');
  if(path.closed)requireNested(rings[0].map(point),rings[1].map(point));
  return {nodes:rings[0],...(rings.length>1?{contours:rings.slice(1),fillRule:path.closed?'evenodd':'nonzero'}:{})};
}

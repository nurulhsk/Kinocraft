import {vectorContours,type VectorPath} from './vectorForge';
import {vectorPaintExtent,visibleVectorPaint} from './vectorPaintExtent';
export type VectorSelectionPoint={x:number;y:number};
export type VectorSelectionBounds={left:number;top:number;right:number;bottom:number};
export type VectorMarqueeMode='contains'|'intersects';
export const VECTOR_MARQUEE_THRESHOLD_PX=4;
const EPS=1e-9;

export function vectorMarqueeBounds(a:VectorSelectionPoint,b:VectorSelectionPoint):VectorSelectionBounds {
  return {left:Math.min(a.x,b.x),top:Math.min(a.y,b.y),right:Math.max(a.x,b.x),bottom:Math.max(a.y,b.y)};
}

export function vectorMarqueeMode(start:VectorSelectionPoint,end:VectorSelectionPoint):VectorMarqueeMode{
  return end.x<start.x?'intersects':'contains';
}

/** Uses the production paint geometry: rounded corners and stacked stroke envelopes included.
 * Clipping masks can ask for unpainted geometry bounds. This remains AABB, not pixel hit-testing. */
export function vectorMarqueePathBounds(path:VectorPath,geometryOnly=false):VectorSelectionBounds|undefined{
  if(vectorContours(path).some(nodes=>nodes.length<2)||(!geometryOnly&&!visibleVectorPaint(path)))return;
  const {minX,minY,maxX,maxY}=vectorPaintExtent(path,!geometryOnly);
  if(![minX,minY,maxX,maxY].every(Number.isFinite))return;
  return {left:minX,top:minY,right:maxX,bottom:maxY};
}

export function vectorMarqueeHits(path:VectorSelectionBounds,region:VectorSelectionBounds,mode:VectorMarqueeMode):boolean {
  if(mode==='contains')return path.left>=region.left-EPS&&path.top>=region.top-EPS&&path.right<=region.right+EPS&&path.bottom<=region.bottom+EPS;
  return path.left<=region.right+EPS&&path.right>=region.left-EPS&&path.top<=region.bottom+EPS&&path.bottom>=region.top-EPS;
}

export function intersectVectorMarqueeBounds(
  a:VectorSelectionBounds|undefined,b:VectorSelectionBounds|undefined,
):VectorSelectionBounds|undefined{
  if(!a||!b)return;
  const joined={left:Math.max(a.left,b.left),top:Math.max(a.top,b.top),right:Math.min(a.right,b.right),bottom:Math.min(a.bottom,b.bottom)};
  return joined.left<=joined.right&&joined.top<=joined.bottom?joined:undefined;
}

export type VectorMarqueeCandidate<Id>={id:Id;path:VectorPath;bounds?:VectorSelectionBounds|null};
export function selectVectorMarquee<Id extends string|number>(
  paths:readonly VectorMarqueeCandidate<Id>[],region:VectorSelectionBounds,mode:VectorMarqueeMode,
  previous:readonly Id[],additive:boolean,
):Id[]{
  const result=new Set<Id>(additive?previous:[]);
  for(const entry of paths){
    const {id,path}=entry;
    const bounds=entry.bounds===undefined?vectorMarqueePathBounds(path):entry.bounds;
    if(bounds&&vectorMarqueeHits(bounds,region,mode))result.add(id);
  }
  return [...result];
}

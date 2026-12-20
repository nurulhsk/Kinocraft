import {pathData,vectorContours,type VectorGraphic} from './vectorForge';
import {visibleVectorPaint} from './vectorPaintExtent';
import {intersectVectorMarqueeBounds,vectorMarqueePathBounds,type VectorMarqueeCandidate} from './vectorMarquee';
import type {VectorMeasurePoint} from './vectorMeasure';

type MaskContains=(d:string,rule:CanvasFillRule)=>(point:VectorMeasurePoint)=>boolean;
/** Anchor eligibility uses exact clip fill rather than rectangular bounds; masks are not editable via guides. */
export function vectorGuideAnchors(graphic:VectorGraphic|undefined,maskContains:MaskContains):VectorMeasurePoint[]{
  const clips=new Map(graphic?.clips?.map(clip=>[clip.target,clip]));
  return graphic?.paths.flatMap((path,i)=>{
    if(!visibleVectorPaint(path))return [];
    const clip=clips.get(i),mask=clip&&graphic.paths[clip.source];
    const contains=clip&&mask?maskContains(pathData(mask),clip.rule??'nonzero'):undefined;
    if(clip&&!contains)return [];
    return vectorContours(path).flatMap((ring,ri)=>ring.flatMap((n,ni)=>{
      const point={x:n.x,y:n.y,anchorLabel:`${path.name}, contour ${ri+1}, anchor ${ni+1}`};
      return !contains||contains(point)?[point]:[];
    }));
  })??[];
}

/** Marquee is an AABB editor selection, not raster or boolean path intersection. */
export function vectorGuideMarqueeCandidates(graphic:VectorGraphic|undefined):VectorMarqueeCandidate<number>[] {
  const clips=new Map(graphic?.clips?.map(clip=>[clip.target,clip]));
  return graphic?.paths.flatMap((path,id)=>{
    const bounds=vectorMarqueePathBounds(path);
    if(!bounds)return [];
    const clip=clips.get(id);
    if(!clip)return [{id,path,bounds}];
    const mask=graphic.paths[clip.source];
    const cropped=intersectVectorMarqueeBounds(bounds,mask?vectorMarqueePathBounds(mask,true):undefined);
    return cropped?[{id,path,bounds:cropped}]:[];
  })??[];
}

/** Canvas is a geometry checker only: no drawing/encoding, and no external files or pixels. */
export function browserVectorGuideAnchors(graphic:VectorGraphic|undefined):VectorMeasurePoint[]{
  const context=typeof document!=='undefined'&&typeof Path2D!=='undefined'?document.createElement('canvas').getContext('2d'):null;
  return vectorGuideAnchors(graphic,(d,rule)=>{
    if(!context)return ()=>false;
    try{
      const region=new Path2D(d);
      return p=>context.isPointInPath(region,p.x,p.y,rule);
    }catch{return ()=>false;}
  });
}

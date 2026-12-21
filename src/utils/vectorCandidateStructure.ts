import type {VectorGraphic} from './vectorForge';
import {visibleVectorPaint} from './vectorPaintExtent';

export function summarizeVectorCandidate(graphic:VectorGraphic){
 const targets=new Set(graphic.clips?.map(clip=>clip.target));
 const sources=new Set(graphic.clips?.map(clip=>clip.source));
 const parts=graphic.paths.map((path,index)=>{
  const contours=path.contours?.length??0;
  const anchors=path.nodes.length+(path.contours?.reduce((count,ring)=>count+ring.length,0)??0);
  // Declared editable paints (including disabled stack entries), not a visual quality measure.
  const gradients=path.paintStack?path.paintStack.filter(entry=>entry.kind==='gradient').length:Number(Boolean(path.gradient));
  return {name:path.name,painted:visibleVectorPaint(path),contours,anchors,gradients,open:!path.closed,
   clipped:targets.has(index),clipSource:sources.has(index)};
 });
 return {parts,paths:parts.length,paintedPaths:parts.filter(p=>p.painted).length,
  compoundPaths:parts.filter(p=>p.contours>0).length,openPaths:parts.filter(p=>p.open).length,
  gradients:parts.reduce((sum,p)=>sum+p.gradients,0),anchorCount:parts.reduce((sum,p)=>sum+p.anchors,0),
  clipLinks:graphic.clips?.length??0};
}

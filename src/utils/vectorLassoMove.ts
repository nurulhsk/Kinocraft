import {isVectorClipLinked} from './vectorClip';
import {replaceVectorContour,vectorContours,type VectorGraphic,type VectorPath} from './vectorForge';
import {vectorMoveEdits,type VectorMoveDelta} from './vectorDirectMove';

export const VECTOR_LINKED_ANCHOR_MOVE_MESSAGE='Unlink clipping before moving a group of anchors. This tool never moves part of a linked mask or target.';
type VectorLassoMoveResult={path:VectorPath;changed:boolean}|{error:string};
export function moveVectorLassoAnchors(
  graphic:VectorGraphic,pathIndex:number,contour:number,indices:readonly number[],delta:VectorMoveDelta,axisLock=false,
):VectorLassoMoveResult{
  const path=Number.isInteger(pathIndex)?graphic.paths[pathIndex]:undefined;
  if(!path)return {error:'The selected path no longer exists.'};
  if(path.locked||path.hidden)return {error:'Unlock and show this path in the outline before moving anchors.'};
  if(isVectorClipLinked(graphic,pathIndex))return {error:VECTOR_LINKED_ANCHOR_MOVE_MESSAGE};
  const nodes=vectorContours(path)[contour];
  const selected=new Set(indices);
  if(!nodes||!indices.length||selected.size!==indices.length||!indices.every(i=>Number.isInteger(i)&&i>=0&&i<nodes.length))
    return {error:'Select anchors on the active contour again.'};
  const picked=nodes.filter((_,i)=>selected.has(i));
  // Translate just the selected controls, but solve ONE common admissible delta before applying any.
  const [edit]=vectorMoveEdits([{id:pathIndex,path:{...path,nodes:picked,contours:undefined}}],delta,axisLock);
  if(!edit)return {path,changed:false};
  let j=0;
  const next=replaceVectorContour(path,contour,nodes.map((node,i)=>selected.has(i)?edit.after.nodes[j++]:node));
  return {path:next,changed:true};
}

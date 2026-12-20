import {vectorContours,type VectorNode,type VectorPath} from './vectorForge';

export type VectorMoveDelta={x:number;y:number};
export type VectorMoveTarget<Id>={id:Id;path:VectorPath};
export type VectorMoveEdit<Id>={id:Id;before:VectorPath;after:VectorPath};
export const VECTOR_MOVE_THRESHOLD_PX=4;
const zero:VectorMoveDelta={x:0,y:0};
const bounded=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));

export function vectorMoveFromScreen(
  dx:number,dy:number,inverse:{a:number;b:number;c:number;d:number},
):VectorMoveDelta|undefined {
  if(Math.hypot(dx,dy)<VECTOR_MOVE_THRESHOLD_PX)return;
  const x=inverse.a*dx+inverse.c*dy,y=inverse.b*dx+inverse.d*dy;
  if(Number.isFinite(x)&&Number.isFinite(y))return {x,y};
}

export function constrainVectorMove(paths:readonly VectorPath[],delta:VectorMoveDelta,axisLock=false):VectorMoveDelta{
  if(!paths.length||![delta.x,delta.y].every(Number.isFinite))return zero;
  let xMin=-Infinity,xMax=Infinity,yMin=-Infinity,yMax=Infinity,points=0;
  const allow=(x:number,y:number,min:number,max:number)=>{
    xMin=Math.max(xMin,min-x);xMax=Math.min(xMax,max-x);
    yMin=Math.max(yMin,min-y);yMax=Math.min(yMax,max-y);points++;
  };
  for(const path of paths)for(const ring of vectorContours(path))for(const n of ring){
    allow(n.x,n.y,0,1000);
    if(n.in)allow(n.in[0],n.in[1],-1000,2000);
    if(n.out)allow(n.out[0],n.out[1],-1000,2000);
  }
  if(!points||![xMin,xMax,yMin,yMax].every(Number.isFinite)||xMin>0||xMax<0||yMin>0||yMax<0)return zero;
  let {x,y}=delta;
  if(axisLock){if(Math.abs(x)>=Math.abs(y))y=0;else x=0;}
  return {x:bounded(x,xMin,xMax),y:bounded(y,yMin,yMax)};
}
const movedNode=(n:VectorNode,{x,y}:VectorMoveDelta):VectorNode=>({
  x:n.x+x,y:n.y+y,
  ...(n.in&&{in:[n.in[0]+x,n.in[1]+y]}),
  ...(n.out&&{out:[n.out[0]+x,n.out[1]+y]}),
});

/** Return a single replacement batch, preserving relative positions, handle vectors, and style. */
export function vectorMoveEdits<Id>(targets:readonly VectorMoveTarget<Id>[],requested:VectorMoveDelta,axisLock=false):VectorMoveEdit<Id>[] {
  const delta=constrainVectorMove(targets.map(t=>t.path),requested,axisLock);
  if(!delta.x&&!delta.y)return [];
  return targets.map(({id,path})=>({id,before:path,after:{...path,nodes:path.nodes.map(n=>movedNode(n,delta)),...(path.contours&&{contours:path.contours.map(ring=>ring.map(n=>movedNode(n,delta)))})}}));
}

/** Reject the entire edit when a target changed during the gesture. */
export function applyVectorMoveEdits<Id>(
  current:readonly VectorMoveTarget<Id>[],edits:readonly VectorMoveEdit<Id>[],
):VectorMoveTarget<Id>[]|undefined{
  if(!edits.length)return;
  const replacements=new Map(edits.map(edit=>[edit.id,edit]));
  const originals=new Map(current.map(target=>[target.id,target.path]));
  if(replacements.size!==edits.length||originals.size!==current.length)return;
  if(edits.some(({id,before})=>originals.get(id)!==before))return;
  return current.map(target=>{const next=replacements.get(target.id);return next?{...target,path:next.after}:target;});
}

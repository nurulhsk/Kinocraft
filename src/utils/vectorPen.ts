import type { VectorNode } from './vectorForge';

export type VectorPenPoint = readonly [number, number];
export const MAX_PEN_ANCHORS=48;
export const PEN_DRAG_THRESHOLD_PX=4;
export type VectorPenGesture = {
  readonly id: number;
  readonly anchor: VectorPenPoint;
  readonly screenStart: VectorPenPoint;
  readonly control: VectorPenPoint;
  readonly dragged: boolean;
};
const finite = (value:number) => {
  if (!Number.isFinite(value)) throw Error('Invalid pen point.');
  return value;
};
const clamp = (v:number, lo:number, hi:number) => Math.min(hi,Math.max(lo,finite(v)));
const point = (p:VectorPenPoint):VectorPenPoint => [finite(p[0]),finite(p[1])];

export function beginVectorPen(id:number, at:VectorPenPoint, onScreen:VectorPenPoint):VectorPenGesture {
  const anchor:VectorPenPoint=[clamp(at[0],0,1000),clamp(at[1],0,1000)];
  return {id,anchor,screenStart:point(onScreen),control:anchor,dragged:false};
}
export function moveVectorPen(g:VectorPenGesture,id:number,at:VectorPenPoint,onScreen:VectorPenPoint):VectorPenGesture {
  if(g.id!==id)return g;
  const [sx,sy]=point(onScreen);
  const dragged=g.dragged||Math.hypot(sx-g.screenStart[0],sy-g.screenStart[1])>=PEN_DRAG_THRESHOLD_PX;
  return {...g,control:point(at),dragged};
}
export function vectorPenNode({anchor:[x,y],control,dragged}:VectorPenGesture):VectorNode {
  if (!dragged) return {x,y};
  // Bound the handle pair along one ray: independently clamping ends would break the tangent.
  const dx=control[0]-x,dy=control[1]-y;
  if(!dx&&!dy)return {x,y};
  const xRoom=Math.min(x+1000,2000-x),yRoom=Math.min(y+1000,2000-y);
  const fraction=Math.min(1,dx?xRoom/Math.abs(dx):1,dy?yRoom/Math.abs(dy):1);
  const a=dx*fraction,b=dy*fraction;
  return {x,y,in:[x-a,y-b],out:[x+a,y+b]};
}

export function appendVectorPenNode(nodes:readonly VectorNode[], next:VectorNode):VectorNode[]|undefined {
  const last=nodes[nodes.length-1];
  if(nodes.length>=MAX_PEN_ANCHORS || (last&&last.x===next.x&&last.y===next.y))return;
  return [...nodes,next];
}

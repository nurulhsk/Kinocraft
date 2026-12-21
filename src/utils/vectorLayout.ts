import {isVectorClipLinked} from './vectorClip';
import {vectorPathEditable} from './vectorPathOutline';
import {vectorContours} from './vectorForge';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {transformVectorPath,type TransformResult} from './vectorTransform';
export type LayoutAxis='x'|'y';
export type AlignEdge='start'|'center'|'end';
export type VectorBounds={left:number;right:number;top:number;bottom:number};

function cubic(a:number,b:number,c:number,d:number,t:number){
 const s=1-t;
 return s*s*s*a+3*s*s*t*b+3*s*t*t*c+t*t*t*d;
}
function roots(a:number,b:number,c:number,d:number){
 const [x,y,z]=[-a+3*b-3*c+d,2*(a-2*b+c),b-a];
 if(Math.abs(x)<1e-10)return Math.abs(y)<1e-10?[]:[-z/y];
 const discriminant=y*y-4*x*z;
 if(discriminant<0)return [];
 const q=-.5*(y+Math.sign(y||1)*Math.sqrt(discriminant));
 return q===0?[0]:[q/x,z/q];
}

/** Exact geometry bounds: cubic extrema, not the bounding box of control handles. Stroke is excluded. */
export function vectorGeometryBounds(path:VectorPath):VectorBounds|undefined{
 if(path.nodes.length<(path.closed?3:2))return;
 const xs:number[]=[],ys:number[]=[];
 for(const ring of vectorContours(path)){
 xs.push(...ring.map(n=>n.x));ys.push(...ring.map(n=>n.y));
 for(let i=0;i<ring.length-1+Number(path.closed);i++){
  const a=ring[i],b=ring[(i+1)%ring.length];
  for(let axis=0;axis<2;axis++){
   const from=axis?a.y:a.x,to=axis?b.y:b.x,h1=a.out?.[axis]??from,h2=b.in?.[axis]??to;
   if(![from,to,h1,h2].every(Number.isFinite))return;
   for(const t of roots(from,h1,h2,to))if(t>0&&t<1)(axis?ys:xs).push(cubic(from,h1,h2,to,t));
  }
 }
 }
 return {left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
}

export const VECTOR_LAYOUT_CLIP_MESSAGE='Align and distribute cannot move a clip source or target. Remove its clip link first, or leave it unselected.';
export function vectorLayoutRestriction(graphic:VectorGraphic,index:number):string{
 const path=Number.isInteger(index)?graphic.paths[index]:undefined;
 if(!path)return 'Select existing paths.';
 if(isVectorClipLinked(graphic,index))return VECTOR_LAYOUT_CLIP_MESSAGE;
 if(!vectorPathEditable(path)||path.hidden)return 'Unlock and show this path before aligning or distributing.';
 return '';
}

export function vectorLayoutKeyRestriction(graphic:VectorGraphic,index:number){
 const key=graphic.paths[index];
 if(!key||key.hidden)return 'Select a visible path to use as the fixed reference.';
 if(isVectorClipLinked(graphic,index))return 'Choose an unclipped path as the fixed reference.';
 return '';
}
type AlignTarget={to:'canvas'|'selection'}|{to:'key';key:number};
type Operation=({kind:'align';axis:LayoutAxis;edge:AlignEdge}&AlignTarget)|{kind:'distribute';axis:LayoutAxis};
export function layoutVectorPaths(graphic:VectorGraphic,indices:readonly number[],operation:Operation):TransformResult{
 const fail=(message:string):TransformResult=>({ok:false,message});
 const key=operation.kind==='align'&&operation.to==='key'?operation.key:undefined;
 if(key!==undefined){
  const restriction=vectorLayoutKeyRestriction(graphic,key);
  if(restriction)return fail(restriction);
 }
 const ids=[...new Set(indices)].filter(index=>index!==key);
 for(const index of ids){const restriction=vectorLayoutRestriction(graphic,index);if(restriction)return fail(restriction);}
 const minimum=operation.kind==='distribute'?3:operation.to==='selection'?2:1;
 if(ids.length<minimum)return fail(`Select at least ${minimum} path${minimum===1?'':'s'}.`);
 const values:{i:number;start:number;end:number}[]=[];
 for(const i of ids){
  const b=vectorGeometryBounds(graphic.paths[i]);
  if(!b)return fail('Finish the selected paths first.');
  values.push(operation.axis==='x'?{i,start:b.left,end:b.right}:{i,start:b.top,end:b.bottom});
 }
 const pos=(start:number,end:number,edge:AlignEdge)=>edge==='start'?start:edge==='end'?end:(start+end)/2;
 const deltas=new Map<number,number>();
 if(operation.kind==='align'){
  const keyBounds=key===undefined?undefined:vectorGeometryBounds(graphic.paths[key]);
  if(key!==undefined&&!keyBounds)return fail('Finish the fixed reference path first.');
  const target=keyBounds
   ? operation.axis==='x'?pos(keyBounds.left,keyBounds.right,operation.edge):pos(keyBounds.top,keyBounds.bottom,operation.edge)
   : operation.to==='canvas'?pos(0,1000,operation.edge):
    pos(Math.min(...values.map(v=>v.start)),Math.max(...values.map(v=>v.end)),operation.edge);
  for(const v of values)deltas.set(v.i,target-pos(v.start,v.end,operation.edge));
 }else{
  values.sort((a,b)=>a.start-b.start||a.i-b.i);
  const first=values[0],last=values.at(-1)!;
  const gap=(last.end-first.start-values.reduce((sum,v)=>sum+v.end-v.start,0))/(values.length-1);
  if(gap< -1e-8)return fail('Not enough space for equal gaps. Move the outer paths farther apart.');
  let next=first.end+gap;
  for(const v of values.slice(1,-1)){deltas.set(v.i,next-v.start);next+=v.end-v.start+gap;}
 }
 let result=graphic;
 for(const [i,delta] of deltas){
  if(Math.abs(delta)<1e-8)continue;
  const next=transformVectorPath(result,i,{kind:'translate',x:operation.axis==='x'?delta:0,y:operation.axis==='y'?delta:0});
  if(!next.ok)return next;
  result=next.graphic;
 }
 return {ok:true,graphic:result};
}

import {vectorContours} from './vectorForge';
import type {VectorGraphic, VectorNode, VectorPath} from './vectorForge';

export type TransformPoint = readonly [number, number];
export type VectorTransform =
 | {kind:'translate'; x:number; y:number}
 | {kind:'rotate'; degrees:number; pivot?:TransformPoint}
 | {kind:'scale'; x:number; y:number; pivot?:TransformPoint}
 | {kind:'mirror'; direction:'horizontal'|'vertical'; pivot?:TransformPoint};
type Bounds = {left:number; top:number; right:number; bottom:number};
type Affine = readonly [number,number,number,number,number,number];
export type TransformResult = {ok:true; graphic:VectorGraphic} | {ok:false; message:string};
const inRange=(n:number,min:number,max:number)=>Number.isFinite(n)&&n>=min&&n<=max;

/** Anchor bounds, deliberately independent of stroke, gradient and protruding handles. */
export function vectorAnchorBounds(path:VectorPath):Bounds | undefined {
 const nodes=vectorContours(path).flat();
 if(!nodes.length||!nodes.every(n=>inRange(n.x,0,1000)&&inRange(n.y,0,1000)))return;
 return {left:Math.min(...nodes.map(n=>n.x)), top:Math.min(...nodes.map(n=>n.y)),
         right:Math.max(...nodes.map(n=>n.x)), bottom:Math.max(...nodes.map(n=>n.y))};
}

function affine(t:VectorTransform, fallback:TransformPoint):Affine|undefined {
 if(t.kind==='translate')return [1,0,0,1,t.x,t.y];
 const [px,py]=t.pivot??fallback;
 if(!Number.isFinite(px)||!Number.isFinite(py))return;
 let a=1,b=0,c=0,d=1;
 if(t.kind==='rotate'){
  const rad=(t.degrees%360)*Math.PI/180;
  a=d=Math.cos(rad); b=Math.sin(rad); c=-b;
 }else if(t.kind==='scale'){
  if(t.x<=0||t.y<=0)return;
  a=t.x;d=t.y;
 }else if(t.direction==='horizontal'){a=-1;}
 else if(t.direction==='vertical'){d=-1;}
 else return;
 return [a,b,c,d,px-a*px-c*py,py-b*px-d*py];
}

const snap=(n:number,low:number,high:number)=>{
 if(Math.abs(n-low)<1e-8)return low;
 if(Math.abs(n-high)<1e-8)return high;
 return n;
};

/** Transform only the chosen path. Out-of-range results reject atomically; never clip shape or handles. */
export function transformVectorPath(graphic:VectorGraphic,index:number,transform:VectorTransform):TransformResult {
 const bad=(message:string):TransformResult=>({ok:false,message});
 const path=Number.isInteger(index)?graphic.paths[index]:undefined;
 const bounds=path&&vectorAnchorBounds(path);
 if(!path||!bounds||path.nodes.length<(path.closed?3:2))return bad('Select a finished path to transform.');
 const m=affine(transform,[(bounds.left+bounds.right)/2,(bounds.top+bounds.bottom)/2]);
 if(!m||!m.every(Number.isFinite))return bad('Enter a valid transform. Scale must be greater than zero.');
 const [a,b,c,d,e,f]=m;
 const apply=(x:number,y:number,lo:number,hi:number):[number,number]|undefined=>{
  const tx=snap(a*x+c*y+e,lo,hi),ty=snap(b*x+d*y+f,lo,hi);
  if(inRange(tx,lo,hi)&&inRange(ty,lo,hi))return [tx,ty];
 };
 const rings:VectorNode[][]=[];
 for(const ring of vectorContours(path)){
 const nodes:VectorNode[]=[];
 for (const orig of ring) {
  const p=apply(orig.x,orig.y,0,1000);
  if(!p)return bad('Transform would move an anchor outside the artboard.');
  const ci=orig.in&&apply(...orig.in,-1000,2000), co=orig.out&&apply(...orig.out,-1000,2000);
  if((orig.in&&!ci)||(orig.out&&!co)) return bad('Transform would move a curve handle outside the editable range.');
  nodes.push({x:p[0],y:p[1],...(ci?{in:ci}:{}),...(co?{out:co}:{})});
 }
 rings.push(nodes);
 }
 const [nodes,...contours]=rings;
 // Paint options remain independent of geometry, including stroke width and gradient angle.
 return {ok:true,graphic:{...graphic,paths:graphic.paths.map((other,i)=>i===index?{...other,nodes,...(path.contours?{contours}:{})}:other)}};
}

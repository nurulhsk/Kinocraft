import {isVectorClipLinked} from './vectorClip';
import {replaceVectorContour,vectorContours,type VectorGraphic,type VectorNode,type VectorPath} from './vectorForge';
export type VectorAnchorConversion='corner'|'smooth'|'symmetric';
export type VectorAnchorReference='in'|'out';
type Point=[number,number];
type Conversion={ok:true;changed:boolean;path:VectorPath}|{ok:false;reason:string};
const EPS=1e-9;
const vec=(p:Point|undefined,n:VectorNode):Point|undefined=>{
  const d:Point|undefined=p&&[p[0]-n.x,p[1]-n.y];
  return d&&Math.hypot(...d)>EPS?d:undefined;
};
const equal=(a?:Point,b?:Point)=>a?.[0]===b?.[0]&&a?.[1]===b?.[1];
const safe=(point:Point)=>point.every(v=>Number.isFinite(v)&&v>=-1000&&v<=2000);

/** Convert existing geometry now, rather than selecting an editing behavior for the next drag.
 * An existing nonzero reference control keeps its exact position; Smooth preserves the
 * other control's length, and Symmetric mirrors the reference length. */
export function convertVectorAnchor(
  graphic:VectorGraphic,pathIndex:number,contour:number,nodeIndex:number,mode:VectorAnchorConversion,reference:VectorAnchorReference='out',
):Conversion {
  const bad=(reason:string):Conversion=>({ok:false,reason});
  const path=Number.isInteger(pathIndex)?graphic.paths[pathIndex]:undefined;
  if(!path)return bad('Choose a path.');
  if(path.locked||path.hidden)return bad('Unlock and show this path in the outline first.');
  if(isVectorClipLinked(graphic,pathIndex))return bad('Unlink clipping before converting part of a mask or target.');
  if(!['corner','smooth','symmetric'].includes(mode)||!['in','out'].includes(reference))return bad('Choose a valid anchor conversion.');
  const nodes=vectorContours(path)[contour];
  const n=Number.isInteger(nodeIndex)?nodes?.[nodeIndex]:undefined;
  if(!nodes||!n)return bad('Choose an anchor.');
  let converted:VectorNode={x:n.x,y:n.y};
  if(mode!=='corner'){
    if(!path.closed&&(nodeIndex===0||nodeIndex===nodes.length-1))return bad('Smooth and symmetric corners need two adjacent segments.');
    const previous=nodes[(nodeIndex+nodes.length-1)%nodes.length],next=nodes[(nodeIndex+1)%nodes.length];
    const before=Math.hypot(n.x-previous.x,n.y-previous.y),after=Math.hypot(next.x-n.x,next.y-n.y);
    if(before<EPS||after<EPS)return bad('Adjacent anchors overlap; separate them before converting.');
    const other=reference==='in'?'out':'in';
    const vRef=vec(n[reference],n),vOther=vec(n[other],n);
    let direction:Point,length:number;
    if(vRef){direction=vRef;length=Math.hypot(...vRef);}
    else if(vOther){direction=[-vOther[0],-vOther[1]];length=mode==='symmetric'?Math.hypot(...vOther):(reference==='out'?after:before)/3;}
    else {
      const t1:Point=[(n.x-previous.x)/before,(n.y-previous.y)/before];
      const t2:Point=[(next.x-n.x)/after,(next.y-n.y)/after];
      const sign=reference==='out'?1:-1;
      direction=[sign*(t1[0]+t2[0]),sign*(t1[1]+t2[1])];
      length=mode==='symmetric'?Math.min(before,after)/3:(reference==='out'?after:before)/3;
    }
    const magnitude=Math.hypot(...direction);
    if(magnitude<EPS||!Number.isFinite(magnitude))return bad('The corner has no stable tangent; drag a reference handle first.');
    const opposingLength=mode==='symmetric'?length:vOther?Math.hypot(...vOther):(other==='out'?after:before)/3;
    const ux=direction[0]/magnitude,uy=direction[1]/magnitude;
    const primary:Point=vRef?n[reference]!:[n.x+ux*length,n.y+uy*length];
    const opposite:Point=!vRef&&vOther?n[other]!:[n.x-ux*opposingLength,n.y-uy*opposingLength];
    if(!safe(primary)||!safe(opposite))return bad('Converted controls would exceed Vector Forge’s handle range.');
    converted={...converted,[reference]:primary,[other]:opposite};
  }
  if(equal(converted.in,n.in)&&equal(converted.out,n.out))return {ok:true,changed:false,path};
  return {ok:true,changed:true,path:replaceVectorContour(path,contour,nodes.map((node,i)=>i===nodeIndex?converted:node))};
}

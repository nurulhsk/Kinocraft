import {validateVectorGraphic,type VectorNode,type VectorPath} from './vectorForge';
import {vectorPathArcPositions,type ArcMarker} from './vectorPathArcMarkers';

type Point=[number,number];
const lerp=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const pos=(n:VectorNode):Point=>[n.x,n.y];

type Cubic=[Point,Point,Point,Point];
function divide([a,b,c,d]:Cubic,t:number):[Cubic,Cubic] {
  const u=lerp(a,b,t),v=lerp(b,c,t),w=lerp(c,d,t);
  const re=lerp(u,v,t), rs=lerp(v,w,t),m=lerp(re,rs,t);
  return [[a,u,re,m],[m,rs,w,d]];
}

/** Return just the active outgoing/incoming controls for one original segment interval. */
export function extractVectorSegmentInterval(start:VectorNode,end:VectorNode,from:number,to:number):[VectorNode,VectorNode] {
  if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||to>1||from>=to){
    throw new RangeError('Invalid editable vector segment interval.');
  }
  if(from===0&&to===1)return [
    {x:start.x,y:start.y,...(start.out?{out:[...start.out] as Point}:{})},
    {x:end.x,y:end.y,...(end.in?{in:[...end.in] as Point}:{})},
  ];
  const a=pos(start),d=pos(end);
  const make=(p:Point,handle:Point|undefined,kind:'in'|'out'):VectorNode=>{
    const [x,y]=p;
    if(x<0||x>1000||y<0||y>1000)throw new Error('The split point is outside the editable artboard.');
    return {x,y,...(handle?{[kind]:handle}:{})};
  };
  if(!start.out&&!end.in)return [make(lerp(a,d,from),undefined,'out'),make(lerp(a,d,to),undefined,'in')];
  let cubic:Cubic=[a,start.out??a,end.in??d,d];
  if(from>0)cubic=divide(cubic,from)[1];
  if(to<1)cubic=divide(cubic,(to-from)/(1-from))[0];
  return [make(cubic[0],cubic[1],'out'),make(cubic[3],cubic[2],'in')];
}

export interface ArcPathSplitOptions {
  /** Strictly between 0 and 1, expressing where on the actual arc to divide. */
  fraction:number;
  tolerance?:number;
}
export interface ArcPathSplitResult {
  pieces:[VectorPath,VectorPath];
  location:ArcMarker;
  /** True when the division coincided with an existing interior anchor. */
  reusedAnchor:boolean;
}

/**
 * Divide one open contour at an arc-length fraction.
 * Locating the parameter is numerically bounded; dividing at that parameter uses
 * de Casteljau and preserves the original Bézier geometry. Paint parameters copy
 * independently to both pieces, but each new open endpoint uses its stroke cap.
 * Dashed paths are rejected because a single phase copied to each piece shifts dashes.
 */
export function splitVectorPathAtArc(path:VectorPath,options:ArcPathSplitOptions):ArcPathSplitResult {
  const {fraction,tolerance=.02}=options;
  if(!Number.isFinite(fraction)||fraction<=0||fraction>=1)throw new RangeError('Choose an arc distance inside the path (between 0% and 100%).');
  if(path.closed||path.contours?.length)throw new Error('Arc division currently accepts one open contour.');
  if(path.strokeStyle?.dash?.length)throw new Error('Remove dashes before dividing at arc distance.');
  const original=validateVectorGraphic({title:'Arc division',paths:[path]}).paths[0];
  const {markers:[location]}=vectorPathArcPositions(original,{fractions:[fraction],tolerance});
  const {segmentIndex:i,t}=location,nodes=original.nodes,n=nodes.length;
  let left:VectorNode[],right:VectorNode[],reusedAnchor=false;
  if(t===0||t===1){
    const anchor=i+Number(t===1);
    if(anchor===0||anchor===n-1)throw new Error('The split is too close to a path endpoint for this tolerance.');
    left=nodes.slice(0,anchor+1);right=nodes.slice(anchor);reusedAnchor=true;
    const {out:_out,...a}=nodes[anchor];
    const {in:_in,...b}=nodes[anchor];
    left[left.length-1]=a;
    right[0]=b;
  }else{
    const start=nodes[i],end=nodes[i+1];
    left=nodes.slice(0,i+1);right=nodes.slice(i+1);
    const [leftStart,leftEnd]=extractVectorSegmentInterval(start,end,0,t);
    const [rightStart,rightEnd]=extractVectorSegmentInterval(start,end,t,1);
    left[i]={...start,out:leftStart.out};
    right[0]={...end,in:rightEnd.in};
    left.push(leftEnd);right.unshift(rightStart);
  }
  const tag=(part:number,partNodes:VectorNode[]):VectorPath=>({...original,name:`${original.name.slice(0,80)} · ${part}`,nodes:partNodes,closed:false});
  const pieces=validateVectorGraphic({title:'Arc division',paths:[tag(1,left),tag(2,right)]}).paths as [VectorPath,VectorPath];
  return {pieces,location,reusedAnchor};
}

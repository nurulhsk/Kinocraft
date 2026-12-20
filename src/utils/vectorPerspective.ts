import {isVectorClipLinked} from './vectorClip';
import {validateVectorGraphic,vectorContours,type VectorGraphic,type VectorPath} from './vectorForge';

export type PerspectivePoint=readonly [number,number];
export type PerspectiveQuad=readonly [PerspectivePoint,PerspectivePoint,PerspectivePoint,PerspectivePoint];
export const VECTOR_PERSPECTIVE_MAX_PATHS=8;
const EPS=1e-8;
const SNAP=1e-7;

export function vectorPerspectiveRestriction(graphic:VectorGraphic,index:number):string {
  const path=graphic.paths[index];
  if(!path)return 'Choose an editable path.';
  if(path.locked||path.hidden)return 'Unlock and show this path before applying perspective.';
  if(path.cornerRadius||path.shadow||path.glow||path.innerShadow)return 'Remove live rounding and effects before applying perspective.';
  if(isVectorClipLinked(graphic,index))return 'Linked clip sources and targets cannot be warped.';
  if(!path.closed)return 'Choose a closed shape.';
  if(vectorContours(path).some(ring=>ring.some(n=>n.in||n.out)))return 'Perspective requires straight edges; it does not approximate Bézier curves.';
  if(path.gradient||path.paintStack?.some(p=>p.kind==='gradient'||p.kind==='pattern'))return 'Perspective requires solid fills, not gradients or patterns.';
  const stroke=(!path.paintStack&&path.width>0&&path.stroke.toLowerCase()!=='none')||
    path.paintStack?.some(p=>p.kind==='stroke'&&p.width>0);
  if(stroke)return 'Outline or remove the stroke before applying true perspective.';
  const fill=path.paintStack?path.paintStack.some(p=>p.kind==='fill'&&p.enabled!==false&&(p.opacity??1)>0):path.fill.toLowerCase()!=='none';
  return fill?'':'Choose artwork with a visible solid fill.';
}

function checkIndices(graphic:VectorGraphic,indices:readonly number[]):void {
  if(indices.length<1||indices.length>VECTOR_PERSPECTIVE_MAX_PATHS||
    new Set(indices).size!==indices.length||indices.some(i=>!Number.isInteger(i)||i<0||i>=graphic.paths.length)){
    throw new Error('Choose 1–8 different editable shapes.');
  }
  for(const i of indices){
    const reason=vectorPerspectiveRestriction(graphic,i);
    if(reason)throw new Error(reason);
  }
}

export function vectorPerspectiveSourceQuad(graphic:VectorGraphic,indices:readonly number[]):PerspectiveQuad{
  checkIndices(graphic,indices);
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const i of indices)for(const ring of vectorContours(graphic.paths[i]))for(const n of ring){
    x0=Math.min(x0,n.x);y0=Math.min(y0,n.y);x1=Math.max(x1,n.x);y1=Math.max(y1,n.y);
  }
  if(!Number.isFinite(x0+y0+x1+y1)||x1-x0<1||y1-y0<1)throw new Error('Perspective needs a source at least one artboard unit wide and tall.');
  return [[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
}

function homography(quad:PerspectiveQuad){
  if(!Array.isArray(quad)||quad.length!==4||quad.some(v=>!Array.isArray(v)||v.length!==2||v.some(x=>!Number.isFinite(x)||x<0||x>1000))){
    throw new Error('Set four corners inside the 0–1000 artboard.');
  }
  for(let i=0;i<4;i++){
    const [ax,ay]=quad[i],[bx,by]=quad[(i+1)%4],[cx,cy]=quad[(i+2)%4];
    const a=[bx-ax,by-ay], b=[cx-bx,cy-by], aa=Math.hypot(...a),bb=Math.hypot(...b);
    if(aa<1||bb<1||(a[0]*b[1]-a[1]*b[0])<=.005*aa*bb){
      throw new Error('The four corners must form a non-folded, clockwise convex frame.');
    }
  }
  const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=quad;
  const dx1=x1-x2,dx2=x3-x2,dx3=x0-x1+x2-x3,dy1=y1-y2,dy2=y3-y2,dy3=y0-y1+y2-y3;
  const det=dx1*dy2-dx2*dy1;
  if(Math.abs(det)<EPS)throw new Error('The perspective frame is too narrow to edit safely.');
  const g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
  const weights=[1,1+g,1+h,1+g+h], min=Math.min(...weights),max=Math.max(...weights);
  if(!Number.isFinite(min)||!Number.isFinite(max)||min<=EPS||max/min>50){
    throw new Error('The perspective is too extreme. Bring the corners closer to a rectangle.');
  }
  const a=x1-x0+g*x1,b=x3-x0+h*x3,d=y1-y0+g*y1,e=y3-y0+h*y3;
  return (u:number,v:number):PerspectivePoint=>{
    const w=1+g*u+h*v;
    return [(a*u+b*v+x0)/w,(d*u+e*v+y0)/w];
  };
}

const snap=(x:number)=>Math.abs(x)<SNAP?0:Math.abs(x-1000)<SNAP?1000:x;

/**
 * Apply a true projective transform to selected straight geometry. A positive
 * homogeneous denominator across the whole source frame ensures no poles or
 * orientation changes. Lines remain exact lines and all rings remain editable.
 * Live strokes, gradients and Béziers are outside this deliberately bounded tool.
 */
export function warpVectorPerspective(graphic:VectorGraphic,indices:readonly number[],quad:PerspectiveQuad):{
  graphic:VectorGraphic;source:PerspectiveQuad;changed:boolean;
}{
  const source=vectorPerspectiveSourceQuad(graphic,indices);
  const project=homography(quad);
  if(quad.every((p,i)=>Math.abs(p[0]-source[i][0])<=EPS&&Math.abs(p[1]-source[i][1])<=EPS)){
    return {graphic,source,changed:false};
  }
  const validated=validateVectorGraphic(graphic);
  const x0=source[0][0],y0=source[0][1],w=source[1][0]-x0,h=source[3][1]-y0;
  const selected=new Set(indices);
  const paths=graphic.paths.map((original,index):VectorPath=>{
    if(!selected.has(index))return original;
    const path=validated.paths[index];
    const [nodes,...contours]=vectorContours(path).map(ring=>ring.map(n=>{
      const [px,py]=project((n.x-x0)/w,(n.y-y0)/h);
      const x=snap(px),y=snap(py);
      if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>1000||y>1000)throw new Error('The perspective result is outside the editable artboard.');
      return {x,y};
    }));
    return {...original,nodes,...(path.contours?.length?{contours}:{})};
  });
  const result={...graphic,paths};
  validateVectorGraphic(result);
  return {graphic:result,source,changed:true};
}

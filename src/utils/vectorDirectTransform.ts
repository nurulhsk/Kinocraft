import {vectorContours,type VectorPath} from './vectorForge';
import {transformVectorPath,type TransformPoint,type VectorTransform} from './vectorTransform';

export type VectorDirectTransformMode='rotate'|'scale';
export type VectorCurveBounds={left:number;top:number;right:number;bottom:number};
const EPS=1e-9, MIN_SCALE=.01;
function extrema(p:number,a:number,b:number,q:number){
  const A=-p+3*a-3*b+q,B=2*(p-2*a+b),C=a-p,disc=B*B-4*A*C;
  let roots:number[]=[];
  if(Math.abs(A)<EPS){if(Math.abs(B)>=EPS)roots=[-C/B];}
  else if(disc>=0){
    const stable=-(B+(B<0?-1:1)*Math.sqrt(disc))/2;
    roots=stable?[stable/A,C/stable]:[-B/(2*A)];
  }
  return roots.filter(t=>t>0&&t<1).map(t=>{
    const u=1-t;
    return u*u*u*p+3*u*u*t*a+3*u*t*t*b+t*t*t*q;
  });
}

/** Tight geometric (unpainted) bounds, including the closing cubic when present. */
export function vectorDirectCurveBounds(path:VectorPath):VectorCurveBounds|undefined{
  if(path.nodes.length<(path.closed?3:2))return;
  const x:number[]=[],y:number[]=[];
  for(const nodes of vectorContours(path)){
    if(nodes.length<(path.closed?3:2))return;
    for(const n of nodes){x.push(n.x);y.push(n.y);}
    for(let i=1;i<nodes.length+Number(path.closed);i++){
      const a=nodes[i-1],b=nodes[i%nodes.length];
      if(!a.out&&!b.in)continue;
      x.push(...extrema(a.x,a.out?.[0]??a.x,b.in?.[0]??b.x,b.x));
      y.push(...extrema(a.y,a.out?.[1]??a.y,b.in?.[1]??b.y,b.y));
    }
  }
  if(![...x,...y].every(Number.isFinite))return;
  return {left:Math.min(...x),right:Math.max(...x),top:Math.min(...y),bottom:Math.max(...y)};
}

export function vectorDirectPivot(bounds:VectorCurveBounds):TransformPoint{
  return [(bounds.left+bounds.right)/2,(bounds.top+bounds.bottom)/2];
}
export function vectorDirectTransform(
  mode:VectorDirectTransformMode,pivot:TransformPoint,
  start:TransformPoint,current:TransformPoint,shift:boolean,
):VectorTransform|undefined{
  if(![...pivot,...start,...current].every(Number.isFinite))return;
  const sx=start[0]-pivot[0],sy=start[1]-pivot[1],cx=current[0]-pivot[0],cy=current[1]-pivot[1];
  const length2=sx*sx+sy*sy;
  if(length2<EPS)return;
  if(mode==='rotate'){
    if(cx*cx+cy*cy<EPS)return;
    const angle=Math.atan2(sx*cy-sy*cx,sx*cx+sy*cy)*180/Math.PI;
    return {kind:'rotate',degrees:shift?Math.round(angle/15)*15:angle,pivot};
  }
  if(mode==='scale'){
    const projection=(cx*sx+cy*sy)/length2;
    const x=shift||Math.abs(sx)<EPS?projection:cx/sx;
    const y=shift||Math.abs(sy)<EPS?projection:cy/sy;
    // Crossing the center must never accidentally mirror or collapse the artwork.
    if(x<MIN_SCALE||y<MIN_SCALE||!Number.isFinite(x)||!Number.isFinite(y))return;
    return {kind:'scale',x,y,pivot};
  }
}

export function previewVectorDirectTransform(path:VectorPath,transform:VectorTransform|undefined):
  {path:VectorPath;changed:boolean;error?:string}{
  if(!transform)return {path,changed:false,error:'Transform cannot cross or collapse into the center.'};
  if((transform.kind==='rotate'&&Math.abs(transform.degrees)<EPS)||
    (transform.kind==='scale'&&Math.abs(transform.x-1)<EPS&&Math.abs(transform.y-1)<EPS))return {path,changed:false};
  const result=transformVectorPath({title:'Transform preview',paths:[path]},0,transform);
  return result.ok?{path:result.graphic.paths[0],changed:true}:{path,changed:false,error:result.message};
}

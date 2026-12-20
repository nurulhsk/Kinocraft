export type VectorLassoPoint={x:number;y:number};
export type VectorLassoSample={point:VectorLassoPoint;screen:VectorLassoPoint};
export type VectorLassoMode='replace'|'add'|'subtract';
const EPS=1e-8, MIN=4;
export const VECTOR_LASSO_MAX_SAMPLES=512;
const finite=(p:VectorLassoPoint)=>Number.isFinite(p.x)&&Number.isFinite(p.y);
const cross=(a:VectorLassoPoint,b:VectorLassoPoint,c:VectorLassoPoint)=>
  (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);

export function appendVectorLassoSample(
  samples:readonly VectorLassoSample[],next:VectorLassoSample,final=false,
):VectorLassoSample[]{
  if(!finite(next.point)||!finite(next.screen))return [...samples];
  const previous=samples.at(-1)?.screen;
  if(previous&&Math.hypot(next.screen.x-previous.x,next.screen.y-previous.y)<(final?EPS:2))return [...samples];
  if(samples.length<VECTOR_LASSO_MAX_SAMPLES)return [...samples,next];
  return [...samples.filter((_,i)=>i%2===0||i===samples.length-1),next];
}

export function vectorAnchorLassoPolygon(samples:readonly VectorLassoSample[]):VectorLassoPoint[]|undefined{
  if(samples.length<3||samples.some(s=>!finite(s.point)||!finite(s.screen)))return;
  const xs=samples.map(s=>s.screen.x),ys=samples.map(s=>s.screen.y);
  if(Math.max(...xs)-Math.min(...xs)<MIN||Math.max(...ys)-Math.min(...ys)<MIN)return;
  const a=samples[0].screen;
  const b=samples.find(s=>Math.hypot(s.screen.x-a.x,s.screen.y-a.y)>=MIN)?.screen;
  if(!b||!samples.some(s=>Math.abs(cross(a,b,s.screen))/Math.hypot(b.x-a.x,b.y-a.y)>=1))return;
  return samples.map(s=>s.point);
}

/** Even-odd lasso fill with edge points selected inclusively; matches SVG preview. */
export function vectorAnchorInsideLasso(point:VectorLassoPoint,polygon:readonly VectorLassoPoint[]):boolean{
  if(!finite(point)||polygon.length<3)return false;
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[j],b=polygon[i];
    if(!finite(a)||!finite(b))return false;
    const length=Math.hypot(a.x-b.x,a.y-b.y);
    if(length>EPS&&Math.abs(cross(a,b,point))/length<=EPS &&
      point.x>=Math.min(a.x,b.x)-EPS&&point.x<=Math.max(a.x,b.x)+EPS&&
      point.y>=Math.min(a.y,b.y)-EPS&&point.y<=Math.max(a.y,b.y)+EPS)return true;
    if((a.y>point.y)!==(b.y>point.y)&&point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
}

export function selectVectorAnchorsInLasso<Id>(
  anchors:readonly {id:Id;point:VectorLassoPoint}[],polygon:readonly VectorLassoPoint[],
  previous:readonly Id[],mode:VectorLassoMode,
):Id[]{
  const next=new Set(mode==='replace'?[]:previous);
  for(const {id,point} of anchors)if(vectorAnchorInsideLasso(point,polygon)){
    if(mode==='subtract')next.delete(id);else next.add(id);
  }
  return [...next];
}

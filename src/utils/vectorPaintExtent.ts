import {vectorRoundedContour} from './vectorCornerRadius';
import {vectorPaintStackVisible} from './vectorPaintStack';
import type {VectorPath} from './vectorForge';

const vectorStrokeVisible=(path:VectorPath)=>path.stroke.toLowerCase()!=='none'&&path.width>0&&(path.strokeStyle?.opacity??1)>0;

const eps=1e-9;
const solveQuadratic=(a:number,b:number,c:number)=>{
 if(Math.abs(a)<eps)return Math.abs(b)<eps?[]:[-c/b];
 const discriminant=b*b-4*a*c;
 if(discriminant< -eps)return [];
 if(Math.abs(discriminant)<eps)return [-b/(2*a)];
 // The second root via c/q avoids cancellation for shallow extrema.
 const q=-.5*(b+(b>=0?1:-1)*Math.sqrt(discriminant));
 return [q/a,c/q];
};
function bezierExtremes(p0:number,p1:number,p2:number,p3:number){
 const a=-p0+3*p1-3*p2+p3,b=3*p0-6*p1+3*p2,c=-3*p0+3*p1;
 const values=[p0,p3];
 for(const t of solveQuadratic(3*a,2*b,c))if(t>0&&t<1)values.push(((a*t+b)*t+c)*t+p0);
 return values;
}
export function vectorPaintExtent(path:VectorPath,includeStroke=true){
 let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 const rounded=vectorRoundedContour(path);
 for(const nodes of rounded?[rounded]:[path.nodes,...(path.contours??[])]){
  minX=Math.min(minX,nodes[0].x);maxX=Math.max(maxX,nodes[0].x);
  minY=Math.min(minY,nodes[0].y);maxY=Math.max(maxY,nodes[0].y);
 for(let i=1;i<nodes.length+Number(path.closed);i++){
  const a=nodes[i-1],b=nodes[i%nodes.length];
  const xs=a.out||b.in?bezierExtremes(a.x,a.out?.[0]??a.x,b.in?.[0]??b.x,b.x):[a.x,b.x];
  const ys=a.out||b.in?bezierExtremes(a.y,a.out?.[1]??a.y,b.in?.[1]??b.y,b.y):[a.y,b.y];
  minX=Math.min(minX,...xs);maxX=Math.max(maxX,...xs);minY=Math.min(minY,...ys);maxY=Math.max(maxY,...ys);
 }
 }
 // Safe envelope for round/bevel and conservative for square caps and miter joins.
 const pad=(width:number,style:VectorPath['strokeStyle'])=>width/2*Math.max(
  style?.cap==='square'?Math.SQRT2:1,
  style?.join==='miter'?(style.miterLimit??4):1,
 );
 const strokePad=!includeStroke?0:path.paintStack?Math.max(0,...path.paintStack.flatMap(p=>p.kind==='stroke'&&p.enabled!==false&&p.width>0&&(p.strokeStyle?.opacity??1)>0
  ?[pad(p.width,p.strokeStyle)]:[])):vectorStrokeVisible(path)?pad(path.width,path.strokeStyle):0;
 return {minX:minX-strokePad,maxX:maxX+strokePad,minY:minY-strokePad,maxY:maxY+strokePad};
}
export function visibleVectorPaint(path:VectorPath){
 if(path.hidden||path.appearance?.opacity===0)return false;
 if(path.paintStack)return vectorPaintStackVisible(path.paintStack,path.closed);
 if(vectorStrokeVisible(path))return true;
 if(!path.closed)return false;
 return path.gradient
  ? !path.gradient.kind||path.gradient.stops.some(stop=>(stop.opacity??1)>0)
  : path.fill!=='none';
}

export type VectorFilterRegion={x:number;y:number;width:number;height:number};
export function vectorEffectExtent(path:VectorPath){
 const source=vectorPaintExtent(path);
 const out={...source};
 const include=(dx:number,dy:number,blur:number)=>{
  // SVG Gaussian approximation has finite support, with conservative 4σ padding.
  const safety=4*blur;
  out.minX=Math.min(out.minX,source.minX+dx-safety);out.maxX=Math.max(out.maxX,source.maxX+dx+safety);
  out.minY=Math.min(out.minY,source.minY+dy-safety);out.maxY=Math.max(out.maxY,source.maxY+dy+safety);
 };
 if(path.shadow&&path.shadow.opacity>0)include(path.shadow.offsetX,path.shadow.offsetY,path.shadow.blur);
 if(path.glow?.mode==='outer'&&path.glow.opacity>0&&path.glow.radius>0)include(0,0,path.glow.radius);
 return out;
}
export function vectorEffectRegion(path:VectorPath):VectorFilterRegion{
 const extent=vectorEffectExtent(path);
 // Expand the filter only, not crop spec, for subpixel raster coverage.
 const x=Math.floor(extent.minX)-2,y=Math.floor(extent.minY)-2;
 return {x,y,width:Math.ceil(extent.maxX)+2-x,height:Math.ceil(extent.maxY)+2-y};
}

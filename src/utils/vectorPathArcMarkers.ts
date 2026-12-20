import type {VectorNode,VectorPath} from './vectorForge';

type Point=readonly [number,number];
type Cubic=readonly [Point,Point,Point,Point];
type SamplablePath=Pick<VectorPath,'nodes'|'closed'|'contours'>;
export interface ArcMarkerOptions {
  count:number;
  /** Select one ring of a compound path; 0 is its primary contour. */
  contourIndex?:number;
  /** Maximum numerical arc-distance error in Vector Forge units; default 0.1. */
  tolerance?:number;
  /** Open paths include both endpoints by default. Closed paths never repeat their origin. */
  includeEndpoints?:boolean;
}
export interface ArcPositionOptions {
  /** Desired fractions of total arc length, in caller-provided order. */
  fractions:readonly number[];
  tolerance?:number;
  contourIndex?:number;
}
export interface ArcMarker {
  x:number;
  y:number;
  angleDegrees:number;
  segmentIndex:number;
  t:number;
  fraction:number;
  estimatedDistance:number;
  /** Distance error versus this fraction of the true total arc length. */
  distanceErrorBound:number;
}
export interface ArcMarkersResult {
  contourIndex:number;
  markers:ArcMarker[];
  estimatedTotalLength:number;
  lengthErrorBound:number;
}

const MAX_LEAVES=16384;
const MAX_DEPTH=24;
const EPS=1e-10;
const plus=(a:Point,b:Point):Point=>[a[0]+b[0],a[1]+b[1]];
const minus=(a:Point,b:Point):Point=>[a[0]-b[0],a[1]-b[1]];
const scale=(p:Point,n:number):Point=>[p[0]*n,p[1]*n];
const length=(p:Point)=>Math.hypot(p[0],p[1]);
const mix=(a:Point,b:Point,t:number)=>plus(a,scale(minus(b,a),t));
function split(c:Cubic,t:number):[Cubic,Cubic]{
  const [a,b,d,e]=c;
  const p=mix(a,b,t),q=mix(b,d,t),r=mix(d,e,t);
  const u=mix(p,q,t),v=mix(q,r,t),m=mix(u,v,t);
  return [[a,p,u,m],[m,v,r,e]];
}
function value(c:Cubic,t:number):Point{return split(c,t)[0][3];}
function bounds([a,b,c,d]:Cubic){
  const lower=length(minus(d,a));
  const upper=length(minus(b,a))+length(minus(c,b))+length(minus(d,c));
  const gap=Math.max(0,upper-lower);
  return {estimate:lower+gap/2,gap};
}
function coord(v:number,lower:number,upper:number){return Number.isFinite(v)&&v>=lower&&v<=upper;}
function toPoint(node:VectorNode):Point{return [node.x,node.y];}
function curve(a:VectorNode,b:VectorNode):Cubic {
  const p=toPoint(a),q=toPoint(b);
  // SVG straight segments are linear in their parameter, not degenerate cubics.
  return a.out||b.in?[p,a.out??p,b.in??q,q]:[p,mix(p,q,1/3),mix(p,q,2/3),q];
}
function angle(c:Cubic,t:number):number{
  const u=1-t, a=minus(c[1],c[0]),b=minus(c[2],c[1]),d=minus(c[3],c[2]);
  let tangent=plus(plus(scale(a,u*u),scale(b,2*u*t)),scale(d,t*t));
  if(length(tangent)<=EPS){
    // At stationary points choose the forward tangent; on a final endpoint use
    // the one-sided direction of traversal from the preceding curve.
    tangent=scale(plus(scale(minus(b,a),u),scale(minus(d,b),t)),t===1?-1:1);
    if(length(tangent)<=EPS)tangent=minus(minus(d,b),minus(b,a));
  }
  if(length(tangent)<=EPS)throw new Error('The path has no usable tangent at a marker.');
  const degrees=(Math.atan2(tangent[1],tangent[0])*180/Math.PI+360)%360;
  return degrees>360-1e-10?0:degrees;
}
type Leaf={c:Cubic;segmentIndex:number;t0:number;t1:number;estimate:number;gap:number;start:number;prefixGap:number};

function locate(leaf:Leaf,local:number,tolerance:number):{u:number;error:number}{
  if(local<=0)return {u:0,error:Math.abs(local)};
  if(local>=leaf.estimate)return {u:1,error:Math.abs(local-leaf.estimate)+leaf.gap/2};
  const [a,b,c,d]=leaf.c;
  if(length(minus(b,mix(a,d,1/3)))<=EPS&&length(minus(c,mix(a,d,2/3)))<=EPS){
    return {u:local/leaf.estimate,error:leaf.gap/2+2*EPS};
  }
  let lo=0,hi=1;
  for(let i=0;i<52;i++){
    const u=(lo+hi)/2;
    const {estimate,gap}=bounds(split(leaf.c,u)[0]);
    const difference=Math.abs(estimate-local);
    if(difference<=tolerance/4)return {u,error:difference+gap/2};
    // Every prefix's chord/polygon gap is no greater than the parent gap, so
    // outside the stop band the sign of this comparison cannot be ambiguous.
    if(estimate<local)lo=u;
    else hi=u;
  }
  throw new Error('The path could not be resampled to the requested accuracy.');
}

/**
 * Sample equal fractions of the true line/cubic arc length within a certified tolerance.
 * Chord length lower-bounds every subcurve; the control polygon upper-bounds it.
 * Tangent degrees follow the Vector Forge screen coordinates (+y down, clockwise positive).
 * The function reads the editable path without moving or rewriting any original anchor.
 */
export function vectorPathArcMarkers(path:SamplablePath,options:ArcMarkerOptions):ArcMarkersResult {
  const {count,includeEndpoints=true}=options;
  if(!Number.isInteger(count)||count<1||count>100||typeof includeEndpoints!=='boolean')throw new RangeError('Choose 1–100 markers.');
  return vectorPathArcPositions(path,{...options,fractions:Array.from({length:count},(_,i)=>
    path.closed?i/count:!includeEndpoints?(i+1)/(count+1):count===1?.5:i/(count-1))});
}

/** Sample specified fractions with the same adaptive arc-length bounds as evenly spaced markers. */
export function vectorPathArcPositions(path:SamplablePath,options:ArcPositionOptions):ArcMarkersResult {
  const {fractions,tolerance=.1,contourIndex=0}=options;
  if(!Array.isArray(fractions)||fractions.length<1||fractions.length>100||fractions.some(f=>!coord(f,0,1))){
    throw new RangeError('Choose 1–100 arc fractions between 0 and 1.');
  }
  if(!coord(tolerance,.001,10))throw new RangeError('Choose an arc tolerance from 0.001 to 10.');
  if(!Number.isInteger(contourIndex)||contourIndex<0||contourIndex>(path.contours?.length??0)||
    (path.contours?.length&&!path.closed))throw new Error('Choose one valid vector contour.');
  const nodes=contourIndex===0?path.nodes:path.contours![contourIndex-1];
  const n=nodes.length;
  if(typeof path.closed!=='boolean'||n<(path.closed?3:2)||n>48||nodes.some(p=>!p||!coord(p.x,0,1000)||!coord(p.y,0,1000)||
    [p.in,p.out].some(h=>h!==undefined&&(!Array.isArray(h)||h.length!==2||h.some(v=>!coord(v,-1000,2000)))))){
    throw new Error('Choose a valid open or closed Vector Forge path.');
  }
  const originals=Array.from({length:n-Number(!path.closed)},(_,i)=>curve(nodes[i],nodes[(i+1)%n]));
  const leaves:Leaf[]=[];
  let estimatedTotalLength=0, totalGap=0, work=0;
  function append(c:Cubic,segmentIndex:number,t0:number,t1:number,budget:number,depth:number){
    if(++work>2*MAX_LEAVES+n||leaves.length>=MAX_LEAVES||depth>MAX_DEPTH)throw new Error('Path is too complex for that accuracy. Try a looser tolerance.');
    const {estimate,gap}=bounds(c);
    if(estimate===0)return;
    if(gap<=budget){
      leaves.push({c,segmentIndex,t0,t1,estimate,gap,start:estimatedTotalLength,prefixGap:totalGap});
      estimatedTotalLength+=estimate;totalGap+=gap;
    }else{
      const [a,b]=split(c,.5), mid=(t0+t1)/2;
      append(a,segmentIndex,t0,mid,budget/2,depth+1);
      append(b,segmentIndex,mid,t1,budget/2,depth+1);
    }
  }
  const spanBudget=tolerance/(4*originals.length);
  originals.forEach((c,i)=>append(c,i,0,1,spanBudget,0));
  if(estimatedTotalLength<=EPS)throw new Error('The path has no measurable length.');
  const lengthErrorBound=totalGap/2+EPS*leaves.length;

  const markers=fractions.map((fraction):ArcMarker=>{
    const estimatedDistance=fraction*estimatedTotalLength;
    let lo=0,hi=leaves.length-1;
    while(lo<hi){
      const mid=(lo+hi)>>1,l=leaves[mid];
      if(estimatedDistance>=l.start+l.estimate)lo=mid+1;
      else hi=mid;
    }
    const leaf=leaves[lo];
    const endpoint=fraction===0||fraction===1;
    const sample=endpoint?{u:fraction,error:0}:locate(leaf,estimatedDistance-leaf.start,tolerance);
    const t=leaf.t0+(leaf.t1-leaf.t0)*sample.u;
    const [x,y]=value(originals[leaf.segmentIndex],t);
    const distanceErrorBound=endpoint?0:leaf.prefixGap/2+sample.error+fraction*lengthErrorBound+EPS*leaves.length;
    if(distanceErrorBound>tolerance)throw new Error('The path could not be resampled to the requested accuracy.');
    return {x,y,angleDegrees:angle(originals[leaf.segmentIndex],t),segmentIndex:leaf.segmentIndex,t,fraction,estimatedDistance,distanceErrorBound};
  });
  return {contourIndex,markers,estimatedTotalLength,lengthErrorBound};
}

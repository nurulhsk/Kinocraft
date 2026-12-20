import {validateVectorGraphic,type VectorNode,type VectorPath} from './vectorForge';

type Point=[number,number];
type Curve=[Point,Point,Point,Point];
const CONTROL_EPS=1e-8;
const SIGNAL_EPS=1e-9;
const MIN_PART=.0001;
const scale=(p:Point,f:number):Point=>[p[0]*f,p[1]*f];
const add=(a:Point,b:Point):Point=>[a[0]+b[0],a[1]+b[1]];
const sub=(a:Point,b:Point):Point=>[a[0]-b[0],a[1]-b[1]];
const len=(p:Point)=>Math.hypot(...p);
const mix=(a:Point,b:Point,t:number):Point=>add(a,scale(sub(b,a),t));
const position=(n:VectorNode):Point=>[n.x,n.y];
const controlInRange=(p:Point):Point=>p.map(v=>Math.abs(v+1000)<=1e-10?-1000:Math.abs(v-2000)<=1e-10?2000:v) as Point;
const second=(a:Point,b:Point,c:Point)=>add(sub(c,scale(b,2)),a);
const third=(a:Point,b:Point,c:Point,d:Point)=>sub(add(sub(d,scale(c,3)),scale(b,3)),a);

function subdivide([a,b,c,d]:Curve,t:number):[Curve,Curve] {
  const u=mix(a,b,t),v=mix(b,c,t),w=mix(c,d,t);
  const r=mix(u,v,t),s=mix(v,w,t),m=mix(r,s,t);
  return [[a,u,r,m],[m,s,w,d]];
}
function tCandidates(left:Curve,right:Curve):number[] {
  const [a,b,c,d]=left,[e,f,g,h]=right;
  const derivatives:[Point,Point,number][]=[
    [sub(d,c),sub(f,e),1],
    [second(b,c,d),second(e,f,g),2],
    [third(a,b,c,d),third(e,f,g,h),3],
  ];
  const result:number[]=[];
  for(const [u,v,k] of derivatives){
    const lu=len(u),lv=len(v);
    if(Math.min(lu,lv)<=SIGNAL_EPS)continue;
    // A shared derivative of order k is scaled by t^k and (1-t)^k.
    const x=lu**(1/k),y=lv**(1/k),ratio=x/(x+y);
    if(ratio>=MIN_PART&&ratio<=1-MIN_PART&&!result.some(t=>Math.abs(t-ratio)<1e-13))result.push(ratio);
  }
  return result;
}
type Match={first:Point;second:Point;splitT:number;maxDeviation:number};
function reconstruct(prev:VectorNode,join:VectorNode,next:VectorNode):Match|undefined{
  if(!prev.out&&!join.in&&!join.out&&!next.in)return undefined;
  const p=position(prev),m=position(join),q=position(next);
  const left:Curve=[p,prev.out??p,join.in??m,m];
  const right:Curve=[m,join.out??m,next.in??q,q];
  let best:Match|undefined;
  for(const t of tCandidates(left,right)){
    const first=controlInRange(add(p,scale(sub(left[1],p),1/t)));
    const second=controlInRange(add(q,scale(sub(right[2],q),1/(1-t))));
    if([...first,...second].some(v=>!Number.isFinite(v)||v< -1000||v>2000))continue;
    const [a,b]=subdivide([p,first,second,q],t);
    const error=Math.max(...[...a,...b].map((node,i)=>len(sub(node,i<4?left[i]:right[i-4]))));
    if(error<=CONTROL_EPS&&(!best||error<best.maxDeviation)){
      best={first,second,splitT:t,maxDeviation:error};
    }
  }
  return best;
}
function replace(path:VectorPath,index:number,match:Match):VectorPath{
  const n=path.nodes.length,a=(index+n-1)%n,b=(index+1)%n;
  const nodes=path.nodes.flatMap((node,i)=>i===index?[]:[i===a?{...node,out:match.first}:i===b?{...node,in:match.second}:node]);
  return {...path,nodes};
}

/** Removes one anchor only if adjacent cubics are provably subdivisions of one cubic.
 * The re-split control coordinates must match within 1e-8 artwork units, which
 * also bounds corresponding curve positions by the Bézier convex hull property.
 */
export function mergeExactVectorBezierAnchor(path:VectorPath,index:number):{
  path:VectorPath;selectedIndex:number;splitT:number;maxDeviation:number;
}{
  if(path.contours?.length)throw new Error('Select a single contour to simplify; compound paths are unchanged.');
  validateVectorGraphic({title:'Simplify Bézier',paths:[path]});
  const n=path.nodes.length;
  if(!Number.isInteger(index)||index<0||index>=n||n<=(path.closed?3:2)||(!path.closed&&(index===0||index===n-1))){
    throw new Error('Select an interior anchor with two adjacent curves.');
  }
  const prev=(index+n-1)%n,next=(index+1)%n;
  const match=reconstruct(path.nodes[prev],path.nodes[index],path.nodes[next]);
  if(!match)throw new Error('These segments are not a verified subdivision of a single Bézier curve.');
  return {path:replace(path,index,match),selectedIndex:prev>index?prev-1:prev,splitT:match.splitT,maxDeviation:match.maxDeviation};
}

/** Iteratively remove only verified Bézier subdivisions. Closed origin, open ends,
 * protected anchors and the Vector Forge minimum node count are retained. */
export function simplifyExactVectorBezierPath(path:VectorPath,preserveIndices:readonly number[]=[]):{
  path:VectorPath;keptIndices:number[];removedCount:number;errorBound:number;
}{
  if(path.contours?.length)throw new Error('Select a single contour to simplify; compound paths are unchanged.');
  validateVectorGraphic({title:'Simplify Bézier',paths:[path]});
  const n=path.nodes.length;
  if(preserveIndices.some(i=>!Number.isInteger(i)||i<0||i>=n))throw new RangeError('Invalid protected Bézier anchor.');
  const keep=new Set([0,...preserveIndices]);
  if(!path.closed)keep.add(n-1);
  let current=path,errorBound=0;
  const indices=path.nodes.map((_,i)=>i);
  while(indices.length>(path.closed?3:2)){
    let removed=false;
    for(let i=1;i<indices.length-Number(!path.closed);i++){
      if(keep.has(indices[i]))continue;
      const match=reconstruct(current.nodes[i-1],current.nodes[i],current.nodes[(i+1)%indices.length]);
      if(!match)continue;
      current=replace(current,i,match);
      errorBound+=match.maxDeviation; // triangle inequality across successive exact-verification checks
      indices.splice(i,1);
      removed=true;
      break;
    }
    if(!removed)break;
  }
  return {path:current,keptIndices:indices,removedCount:n-indices.length,errorBound};
}

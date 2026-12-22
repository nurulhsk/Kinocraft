import {MAX_VECTOR_PATHS} from './vectorLimits';
import {replaceVectorKnifePieces,vectorKnifeTargetRestriction} from './vectorKnifeReplacement';
import {extractVectorSegmentInterval} from './vectorArcPathSplit';
import {validateVectorGraphic,type VectorGraphic,type VectorNode,type VectorPath} from './vectorForge';

type Point=readonly [number,number];
type Cubic=readonly [Point,Point,Point,Point];
type Values=readonly [number,number,number,number];
export type VectorBezierBlade=readonly [Point,Point];
export interface VectorBezierBladeHit {
  kind:'crossing'|'touch';
  segmentIndex:number;
  t:number;
  x:number;
  y:number;
  /** Normalized position on the finite blade. */
  bladeT:number;
  residual:number;
}
type Basis={origin:Point;direction:Point;length:number};
const SIGN_EPS=1e-10;
const GEOMETRY_EPS=1e-7;
const PARAM_EPS=1e-12;
const minus=(a:Point,b:Point):Point=>[a[0]-b[0],a[1]-b[1]];
const dot=(a:Point,b:Point)=>a[0]*b[0]+a[1]*b[1];
const cross=(a:Point,b:Point)=>a[0]*b[1]-a[1]*b[0];
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const sign=(x:number)=>x>SIGN_EPS?1:x< -SIGN_EPS?-1:0;
const pos=(n:VectorNode):Point=>[n.x,n.y];
const at=(v:Values,t:number)=>mix(mix(mix(v[0],v[1],t),mix(v[1],v[2],t),t),mix(mix(v[1],v[2],t),mix(v[2],v[3],t),t),t);
const curveAt=(c:Cubic,t:number):Point=>[at([c[0][0],c[1][0],c[2][0],c[3][0]],t),at([c[0][1],c[1][1],c[2][1],c[3][1]],t)];

function toCubic(a:VectorNode,b:VectorNode):Cubic {
  const p=pos(a),q=pos(b);
  if(a.out||b.in)return [p,a.out??p,b.in??q,q];
  return [p,[mix(p[0],q[0],1/3),mix(p[1],q[1],1/3)],[mix(p[0],q[0],2/3),mix(p[1],q[1],2/3)],q];
}
function basis(blade:VectorBezierBlade):Basis{
  if(!Array.isArray(blade)||blade.length!==2||blade.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n)||n<0||n>1000))){
    throw new Error('Put both blade points inside the 0–1000 artboard.');
  }
  const delta=minus(blade[1],blade[0]),length=Math.hypot(...delta);
  if(length<1)throw new Error('The straight blade needs two distinct endpoints.');
  return {origin:blade[0],direction:[delta[0]/length,delta[1]/length],length};
}
const signed=(p:Point,axes:Basis)=>cross(axes.direction,minus(p,axes.origin));
const projection=(p:Point,axes:Basis)=>dot(axes.direction,minus(p,axes.origin));
function stationary(v:Values):number[]{
  // The cubic signed distance derivative is quadratic in power form. Scaling
  // its coefficients and using a stable quadratic formula guards near-linear cases.
  const a=3*(-v[0]+3*v[1]-3*v[2]+v[3]),b=6*(v[0]-2*v[1]+v[2]),c=3*(v[1]-v[0]);
  const scale=Math.max(Math.abs(a),Math.abs(b),Math.abs(c));
  if(!scale)return [];
  const A=a/scale,B=b/scale,C=c/scale;
  let found:number[]=[];
  if(Math.abs(A)<=1e-14){
    if(Math.abs(B)>1e-14)found=[-C/B];
  }else{
    const disc=B*B-4*A*C;
    if(disc>=-1e-14){
      const s=Math.sqrt(Math.max(0,disc));
      const q=-.5*(B+(B>=0?s:-s));
      found=q===0?[-B/(2*A)]:[q/A,C/q];
    }
  }
  return found.filter(t=>t>PARAM_EPS&&t<1-PARAM_EPS).sort((x,y)=>x-y)
    .filter((t,i,list)=>i===0||t-list[i-1]>PARAM_EPS);
}
function bisect(v:Values,lo:number,hi:number):number {
  const left=at(v,lo);
  for(let i=0;i<60&&hi-lo>1e-14;i++){
    const mid=(lo+hi)/2,current=at(v,mid);
    if(current===0)return mid;
    if((current>0)===(left>0))lo=mid;
    else hi=mid;
  }
  return (lo+hi)/2;
}
function boundedHit(axes:Basis,p:Point,segmentIndex:number,t:number,kind:VectorBezierBladeHit['kind']):VectorBezierBladeHit|undefined{
  const s=projection(p,axes);
  if(s< -GEOMETRY_EPS||s>axes.length+GEOMETRY_EPS)return;
  const residual=Math.abs(signed(p,axes));
  if(residual>GEOMETRY_EPS)throw new Error('A blade intersection could not be located within artboard precision.');
  return {kind,segmentIndex,t,x:p[0],y:p[1],bladeT:Math.max(0,Math.min(1,s/axes.length)),residual};
}
function intersectsBladeRange(c:Cubic,axes:Basis){
  const along=c.map(p=>projection(p,axes));
  return Math.max(...along)>=-GEOMETRY_EPS&&Math.min(...along)<=axes.length+GEOMETRY_EPS;
}
function signNearEnd(v:Values,reverse=false):number{
  const ordered=reverse?[...v].reverse():v;
  return ordered.map(sign).find(s=>s!==0)??0;
}
function scan(path:VectorPath,blade:VectorBezierBlade):VectorBezierBladeHit[]{
  const axes=basis(blade), nodes=path.nodes;
  if(path.closed||path.contours?.length||nodes.length<2)throw new Error('The Bézier blade needs one open path.');
  const cubics=nodes.slice(1).map((b,i)=>toCubic(nodes[i],b));
  const coefficients=cubics.map(c=>c.map(p=>signed(p,axes)) as unknown as Values);
  const hits:VectorBezierBladeHit[]=[];
  for(let i=0;i<cubics.length;i++){
    const c=cubics[i],v=coefficients[i];
    if(!intersectsBladeRange(c,axes))continue;
    if(v.every(x=>Math.abs(x)<=SIGN_EPS))throw new Error('A curve overlaps the blade; a unique editable cut cannot be determined.');
    const critical=stationary(v), breaks=[0,...critical,1], values=breaks.map(t=>at(v,t));
    for(let j=1;j+1<breaks.length;j++){
      if(sign(values[j])!==0)continue;
      const t=breaks[j],point=curveAt(c,t);
      if(projection(point,axes)<-GEOMETRY_EPS||projection(point,axes)>axes.length+GEOMETRY_EPS)continue;
      // Detect a numerically near contact without collapsing two unresolved roots
      // into one purported tangent. The ordinary floating-point cancellation floor
      // accommodates exact constructed tangencies in artboard coordinates.
      const cancellation=32*Number.EPSILON*Math.max(1,...v.map(Math.abs));
      if(Math.abs(values[j])>cancellation)throw new Error('The blade is too close to an ambiguous tangency.');
      const left=sign(at(v,(breaks[j-1]+t)/2)), right=sign(at(v,(t+breaks[j+1])/2));
      if(!left||!right)throw new Error('The blade is too close to an ambiguous tangency.');
      const hit=boundedHit(axes,point,i,t,left===right?'touch':'crossing');
      if(hit)hits.push(hit);
    }
    for(let j=0;j+1<breaks.length;j++){
      if(sign(values[j])*sign(values[j+1])!==-1)continue;
      const t=bisect(v,breaks[j],breaks[j+1]);
      if(t<=PARAM_EPS||t>=1-PARAM_EPS)throw new Error('A blade cut is too close to an existing anchor.');
      const hit=boundedHit(axes,curveAt(c,t),i,t,'crossing');
      if(hit)hits.push(hit);
    }
  }
  // Existing anchors are handled once as shared vertices, not twice via neighboring spans.
  for(let i=0;i<nodes.length;i++){
    const p=pos(nodes[i]);
    if(Math.abs(signed(p,axes))>SIGN_EPS)continue;
    const before=i>0?signNearEnd(coefficients[i-1],true):0;
    const after=i<cubics.length?signNearEnd(coefficients[i]):0;
    const last=i===cubics.length;
    const hit=boundedHit(axes,p,last?i-1:i,last?1:0,before*after===-1?'crossing':'touch');
    if(hit)hits.push(hit);
  }
  return hits.sort((a,b)=>a.segmentIndex-b.segmentIndex||a.t-b.t);
}

export function inspectVectorBezierBlade(path:VectorPath,blade:VectorBezierBlade):VectorBezierBladeHit[]{
  if(path.locked||path.hidden)throw new Error('Unlock and show this path before cutting.');
  const validated=validateVectorGraphic({title:'Inspect Bézier blade',paths:[path]}).paths[0];
  return scan(validated,blade);
}

export function splitOpenVectorBezierWithBlade(graphic:VectorGraphic,index:number,blade:VectorBezierBlade):{
  graphic:VectorGraphic;pieceIndices:number[];hits:VectorBezierBladeHit[];
}{
  if(!Number.isInteger(index)||index<0||index>=graphic.paths.length)throw new Error('Choose one editable open path.');
  const restriction=vectorKnifeTargetRestriction(graphic,index);
  if(restriction)throw new Error(restriction);
  const source=validateVectorGraphic(graphic).paths[index];
  if(source.cornerRadius)throw new Error('Remove live corner rounding before cutting.');
  if(source.strokeStyle?.dash?.length||source.paintStack?.some(p=>p.kind==='stroke'&&p.strokeStyle?.dash?.length)){
    throw new Error('Remove dashes before cutting, otherwise their phase would shift.');
  }
  const hits=scan(source,blade);
  const crossings=hits.filter(h=>h.kind==='crossing');
  if(!crossings.length)return {graphic,pieceIndices:[],hits};
  if(graphic.paths.length+crossings.length>MAX_VECTOR_PATHS)throw new Error(`Blade cuts would exceed the drawing’s ${MAX_VECTOR_PATHS}-path limit.`);
  const result:VectorNode[][]=[];
  let current:VectorNode[]=[];
  const nodes=source.nodes;
  for(let i=0;i+1<nodes.length;i++){
    const cuts=crossings.filter(h=>h.segmentIndex===i).map(h=>h.t);
    if(cuts[0]===0){result.push(current);current=[];cuts.shift();}
    const breaks=[0,...cuts,1];
    for(let j=0;j+1<breaks.length;j++){
      if(breaks[j+1]-breaks[j]<=PARAM_EPS)throw new Error('Two blade contacts are too close to separate safely.');
      const [a,b]=extractVectorSegmentInterval(nodes[i],nodes[i+1],breaks[j],breaks[j+1]);
      if(!current.length)current.push(a);
      else if(a.out)current[current.length-1].out=a.out;
      current.push(b);
      if(j+1<breaks.length-1){result.push(current);current=[];}
    }
  }
  if(current.length)result.push(current);
  if(result.length!==crossings.length+1||result.some(p=>p.length<2||p.length>48)){
    throw new Error('The resulting segments are outside the editable path bounds.');
  }
  const pieces=result.map((nodes,i):VectorPath=>({...source,name:`${source.name.slice(0,80)} · Blade ${i+1}`,nodes}));
  const next=replaceVectorKnifePieces(graphic,index,pieces);
  return {graphic:next,pieceIndices:pieces.map((_,i)=>index+i),hits};
}

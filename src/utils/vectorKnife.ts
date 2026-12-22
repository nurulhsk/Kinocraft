import {MAX_VECTOR_PATHS} from './vectorLimits';
import {replaceVectorKnifePieces,vectorKnifeTargetRestriction} from './vectorKnifeReplacement';
import {validateVectorGraphic,type VectorGraphic,type VectorPath,type VectorNode} from './vectorForge';

export type KnifePoint=readonly [number,number];
export type KnifeLine=readonly [KnifePoint,KnifePoint];
const EPS=1e-7;
const dist=(a:KnifePoint,b:KnifePoint)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const sub=(a:KnifePoint,b:KnifePoint):KnifePoint=>[a[0]-b[0],a[1]-b[1]];
const cross=(a:KnifePoint,b:KnifePoint)=>a[0]*b[1]-a[1]*b[0];
const dot=(a:KnifePoint,b:KnifePoint)=>a[0]*b[0]+a[1]*b[1];
const sign=(v:number)=>v>EPS?1:v< -EPS?-1:0;
const point=(n:VectorNode):KnifePoint=>[n.x,n.y];
export interface VectorKnifeResult {graphic:VectorGraphic;pieceIndices:number[];seams:KnifeLine[];}

export function vectorKnifeRestriction(graphic:VectorGraphic,index:number):string{
  const restriction=vectorKnifeTargetRestriction(graphic,index);
  if(restriction)return restriction;
  const p=graphic.paths[index];
  if(!p.closed||p.contours?.length)return 'Knife needs a single closed polygon without compound contours.';
  if(p.cornerRadius||p.nodes.some(n=>n.in||n.out))return 'Knife cuts straight edges only. Rounded corners and Bézier curves stay unchanged.';
  if(p.gradient||p.paintStack?.some(v=>v.kind==='gradient'))return 'Knife needs solid fills; gradient paint is not warped.';
  if((!p.paintStack&&p.width>0&&p.stroke.toLowerCase()!=='none')||p.paintStack?.some(v=>v.kind==='stroke'&&v.width>0)){
    return 'Outline or remove the stroke before cutting.';
  }
  const visible=p.paintStack?p.paintStack.some(v=>v.kind==='fill'&&v.enabled!==false&&(v.opacity??1)>0):p.fill.toLowerCase()!=='none';
  return visible?'':'Knife needs a visible solid fill.';
}
function signedArea(p:readonly KnifePoint[]):number{
  let twice=0;
  for(let i=1;i+1<p.length;i++)twice+=cross(sub(p[i],p[0]),sub(p[i+1],p[0]));
  return twice/2;
}
function orient(a:KnifePoint,b:KnifePoint,c:KnifePoint){
  return sign(cross(sub(b,a),sub(c,a))/dist(a,b));
}
function intersects(a:KnifePoint,b:KnifePoint,c:KnifePoint,d:KnifePoint){
  for(const i of [0,1] as const)if(Math.max(a[i],b[i])+EPS<Math.min(c[i],d[i])||Math.max(c[i],d[i])+EPS<Math.min(a[i],b[i]))return false;
  return orient(a,b,c)*orient(a,b,d)<=0&&orient(c,d,a)*orient(c,d,b)<=0;
}
function requireSimple(p:readonly KnifePoint[]){
  const n=p.length;
  if(Math.abs(signedArea(p))<=EPS||p.some((a,i)=>p.some((b,j)=>j>i&&dist(a,b)<=EPS))){
    throw new Error('Knife needs a simple polygon with distinct corners and nonzero area.');
  }
  for(let i=0;i<n;i++){
    const a=p[i],b=p[(i+1)%n],c=p[(i+2)%n];
    if(orient(a,b,c)===0&&dot(sub(b,a),sub(c,b))<0)throw new Error('The polygon doubles back.');
    for(let j=i+2;j<n;j++)if(!(i===0&&j===n-1)&&intersects(a,b,p[j],p[(j+1)%n])){
      throw new Error('The polygon has crossing or touching sides.');
    }
  }
}

export function defaultVectorKnifeLine(path:VectorPath):KnifeLine{
  const xs=path.nodes.map(n=>n.x),ys=path.nodes.map(n=>n.y);
  const y=(Math.min(...ys)+Math.max(...ys))/2;
  return [[Math.max(0,Math.min(...xs)-40),y],[Math.min(1000,Math.max(...xs)+40),y]];
}

type Crossing={id:number;edge:number;at:KnifePoint;t:number};
function buildPieces(p:readonly KnifePoint[],line:KnifeLine):{pieces:KnifePoint[][];seams:KnifeLine[]} {
  requireSimple(p);
  if(!Array.isArray(line)||line.length!==2||line.some(a=>!Array.isArray(a)||a.length!==2||a.some(x=>!Number.isFinite(x)||x<0||x>1000))){
    throw new Error('Place both knife points inside the 0–1000 artboard.');
  }
  const [start,end]=line,len=dist(start,end);
  if(len<1)throw new Error('The knife line needs two distinct points.');
  const diff=sub(end,start),dir=[diff[0]/len,diff[1]/len] as const;
  const side=p.map(q=>cross(dir,sub(q,start)));
  if(side.some(v=>Math.abs(v)<=EPS))throw new Error('The knife touches a corner or runs along an edge. Move it slightly to cut cleanly.');
  const hits:Crossing[]=[];
  for(let i=0;i<p.length;i++){
    const j=(i+1)%p.length;
    if((side[i]<0)===(side[j]<0))continue;
    const fraction=side[i]/(side[i]-side[j]), a=p[i], b=p[j];
    const at:KnifePoint=[a[0]+fraction*(b[0]-a[0]),a[1]+fraction*(b[1]-a[1])];
    hits.push({id:hits.length,edge:i,at,t:dot(dir,sub(at,start))});
  }
  hits.sort((a,b)=>a.t-b.t);
  if(hits.length%2!==0)throw new Error('The knife crosses an ambiguous polygon boundary.');
  const active:Crossing[]=[], mate=new Map<number,number>(),seams:KnifeLine[]=[];
  for(let i=0;i<hits.length;i+=2){
    const a=hits[i],b=hits[i+1];
    if(b.t-a.t<=EPS)throw new Error('The knife grazes the boundary too closely.');
    if(Math.min(b.t,len)-Math.max(a.t,0)<=EPS)continue;
    if(a.t< -EPS||b.t>len+EPS)throw new Error('The knife starts or stops inside the filled shape. Extend it across the boundary.');
    active.push(a,b);mate.set(a.id,b.id);mate.set(b.id,a.id);seams.push([a.at,b.at]);
  }
  if(!seams.length)throw new Error('The knife does not fully cross the filled shape.');

  const byEdge=new Map(active.map(c=>[c.edge,c]));
  const boundary:{at:KnifePoint;id?:number}[]=[];
  for(let i=0;i<p.length;i++){
    boundary.push({at:p[i]});
    const cut=byEdge.get(i);if(cut)boundary.push({at:cut.at,id:cut.id});
  }
  const arcs=new Map<number,{points:KnifePoint[];arrival:number}>();
  for(let i=0;i<boundary.length;i++){
    const id=boundary[i].id;if(id===undefined)continue;
    const points:KnifePoint[]=[boundary[i].at];
    for(let j=(i+1)%boundary.length;j!==i;j=(j+1)%boundary.length){
      const item=boundary[j];points.push(item.at);
      if(item.id!==undefined){arcs.set(id,{points,arrival:item.id});break;}
    }
  }
  const pieces:KnifePoint[][]=[],visited=new Set<number>();
  for(const from of arcs.keys()){
    if(visited.has(from))continue;
    const piece:KnifePoint[]=[];
    let next=from;
    do{
      const arc=arcs.get(next);
      if(!arc||visited.has(next))throw new Error('Could not trace a safe editable cut.');
      visited.add(next);piece.push(...arc.points);
      const jump=mate.get(arc.arrival);if(jump===undefined)throw new Error('Could not trace an editable seam.');
      next=jump;
    }while(next!==from);
    if(piece.length>48)throw new Error('A cut piece would exceed 48 editable anchors. Simplify the original path first.');
    requireSimple(piece);
    pieces.push(piece);
  }
  const originalArea=signedArea(p);
  const signed=pieces.map(signedArea);
  const error=Math.abs(signed.reduce((sum,v)=>sum+v,0)-originalArea);
  if(pieces.length!==seams.length+1||signed.some(a=>Math.sign(a)!==Math.sign(originalArea))||error>Math.max(1e-6,Math.abs(originalArea)*1e-10)){
    throw new Error('Could not preserve the polygon area with this cut.');
  }
  return {pieces,seams};
}

/** Cut only filled intervals fully crossed by this finite segment. No fill is deleted. */
export function cutVectorPolygonWithKnife(graphic:VectorGraphic,index:number,line:KnifeLine):VectorKnifeResult{
  if(!Number.isInteger(index)||index<0||index>=graphic.paths.length)throw new Error('Choose one editable polygon.');
  const restriction=vectorKnifeRestriction(graphic,index);
  if(restriction)throw new Error(restriction);
  const source=validateVectorGraphic(graphic).paths[index];
  const {pieces,seams}=buildPieces(source.nodes.map(point),line);
  if(graphic.paths.length-1+pieces.length>MAX_VECTOR_PATHS)throw new Error(`This cut would exceed the drawing’s ${MAX_VECTOR_PATHS}-path limit.`);
  const replacement=pieces.map((nodes,i):VectorPath=>({...source,name:`${source.name.slice(0,80)} · Cut ${i+1}`,
    nodes:nodes.map(([x,y])=>({x,y}))}));
  const result=replaceVectorKnifePieces(graphic,index,replacement);
  return {graphic:result,pieceIndices:pieces.map((_,i)=>index+i),seams};
}

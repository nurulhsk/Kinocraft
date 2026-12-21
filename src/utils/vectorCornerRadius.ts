export const MAX_VECTOR_CORNER_RADIUS=500;
export interface CornerNode{x:number;y:number;in?:[number,number];out?:[number,number]}
export interface CornerPath{closed:boolean;nodes:CornerNode[];contours?:CornerNode[][];cornerRadius?:number}
type Point={x:number;y:number};
type Corner={start:Point;end:Point;controls?:[Point,Point]};
const EPS=1e-6;

/** Optional radius in the artwork's 1000-unit coordinate space. Zero is the legacy shape. */
export function validateVectorCornerRadius(value:unknown):number|undefined{
  if(value===undefined||value===0)return undefined;
  if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>MAX_VECTOR_CORNER_RADIUS)
    throw new Error('Corner radius must be between 0 and 500.');
  return value;
}
export function supportsVectorCornerRadius(path:Pick<CornerPath,'closed'|'nodes'|'contours'>):boolean{
  return path.closed&&!path.contours&&path.nodes.length>=3&&path.nodes.every(n=>!n.in&&!n.out&&Number.isFinite(n.x)&&Number.isFinite(n.y));
}

function corner(previous:Point,p:Point,next:Point,radius:number):Corner{
  const ux=previous.x-p.x,uy=previous.y-p.y,vx=next.x-p.x,vy=next.y-p.y;
  const lenU=Math.hypot(ux,uy),lenV=Math.hypot(vx,vy);
  const flat={start:p,end:p};
  if(lenU<EPS||lenV<EPS)return flat;
  const u={x:ux/lenU,y:uy/lenU},v={x:vx/lenV,y:vy/lenV};
  const angle=Math.acos(Math.max(-1,Math.min(1,u.x*v.x+u.y*v.y)));
  if(angle<EPS||Math.PI-angle<EPS)return flat;
  const tangent=Math.tan(angle/2);
  // Each vertex may consume at most half of either edge. Handles never overlap,
  // even for oversized radii or a short edge next to a long one.
  const distance=Math.min(radius/tangent,lenU/2,lenV/2);
  if(distance<EPS)return flat;
  const effectiveRadius=distance*tangent;
  const h=4/3*Math.tan((Math.PI-angle)/4)*effectiveRadius;
  const start={x:p.x+u.x*distance,y:p.y+u.y*distance};
  const end={x:p.x+v.x*distance,y:p.y+v.y*distance};
  return {start,end,controls:[
    {x:start.x-u.x*h,y:start.y-u.y*h},
    {x:end.x-v.x*h,y:end.y-v.y*h},
  ]};
}

const round=(value:number)=>Number(value.toFixed(4));
const roundedPoint=(p:Point):Point=>({x:round(p.x),y:round(p.y)});
const handle=(p:Point):[number,number]=>[round(p.x),round(p.y)];
const xy=(p:Point)=>`${p.x} ${p.y}`;

/** The derived cubic is shared by preview, export and exact crop. Source anchors stay untouched. */
export function vectorRoundedContour(path:CornerPath):CornerNode[]|undefined{
  const radius=validateVectorCornerRadius(path.cornerRadius);
  if(!radius||!supportsVectorCornerRadius(path))return undefined;
  const {nodes}=path,n=nodes.length;
  const corners=nodes.map((p,i)=>corner(nodes[(i+n-1)%n],p,nodes[(i+1)%n],radius));
  if(!corners.some(item=>item.controls))return undefined;
  const first=corners[0];
  const result:CornerNode[]=[{...roundedPoint(first.end),...(first.controls?{in:handle(first.controls[1])}:{})}];
  for(let i=1;i<n;i++){
    const {start,end,controls}=corners[i];
    result.push({...roundedPoint(start),...(controls?{out:handle(controls[0])}:{})});
    if(controls)result.push({...roundedPoint(end),in:handle(controls[1])});
  }
  if(first.controls)result.push({...roundedPoint(first.start),out:handle(first.controls[0])});
  return result;
}

export function vectorRoundedPathData(path:CornerPath):string|undefined{
  const nodes=vectorRoundedContour(path);
  if(!nodes)return undefined;
  let d=`M ${xy(nodes[0])}`;
  for(let i=1;i<=nodes.length;i++){
    const prev=nodes[i-1],next=nodes[i%nodes.length];
    if(prev.out||next.in)d+=` C ${(prev.out??[prev.x,prev.y]).join(' ')} ${(next.in??[next.x,next.y]).join(' ')} ${xy(next)}`;
    else d+=` L ${xy(next)}`;
  }
  return d+' Z';
}

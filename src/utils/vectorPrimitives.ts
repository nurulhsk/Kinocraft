import type {VectorNode,VectorPath} from './vectorForge';

type Box={x:number;y:number;width:number;height:number};
export type VectorPrimitiveSpec=Box & (
  {kind:'ellipse'} |
  {kind:'rectangle';radius:number} |
  {kind:'polygon';sides:number} |
  {kind:'star';points:number;innerRatio:number}
);
export type VectorPrimitiveStyle=Pick<VectorPath,'fill'|'stroke'|'width'>;
const STYLES:VectorPrimitiveStyle={fill:'#3d8f82',stroke:'#a8ebdd',width:4};
const KAPPA=4*(Math.SQRT2-1)/3;
const finite=(v:number)=>Number.isFinite(v);
const counts=(v:number,min:number,max:number)=>{
  if(!Number.isInteger(v)||v<min||v>max)throw Error(`Use a whole count from ${min} to ${max}.`);
};
type Point = [number, number];
const pair=(x:number,y:number):Point=>[x,y];
const node=(x:number,y:number,i?:Point,o?:Point):VectorNode=>({x,y,...(i&&{in:i}),...(o&&{out:o})});

function ellipse(x:number,y:number,w:number,h:number):VectorNode[]{
  const rx=w/2,ry=h/2,cx=x+rx,cy=y+ry,right=x+w,bottom=y+h;
  const a=rx*KAPPA,b=ry*KAPPA;
  return [
    node(cx,y,pair(cx-a,y),pair(cx+a,y)),
    node(right,cy,pair(right,cy-b),pair(right,cy+b)),
    node(cx,bottom,pair(cx+a,bottom),pair(cx-a,bottom)),
    node(x,cy,pair(x,cy+b),pair(x,cy-b)),
  ];
}
function rectangle(x:number,y:number,w:number,h:number,r:number):VectorNode[]{
  if(!finite(r)||r<0||r>Math.min(w,h)/2)throw Error('Corner radius must be between zero and half the shorter side.');
  const R=x+w,B=y+h,k=r*KAPPA;
  if(r===0)return [node(x,y),node(R,y),node(R,B),node(x,B)];
  // The following ordered straight/quarter-arc pairs also work at maximum radius.
  // Omit zero-length straight edges while keeping both adjacent arc handles.
  const midX=x+w/2,midY=y+h/2;
  const l=r===w/2?midX:x+r,rr=r===w/2?midX:R-r;
  const t=r===h/2?midY:y+r,b=r===h/2?midY:B-r;
  const raw=[
    node(l,y,pair(l-k,y)),node(rr,y,undefined,pair(rr+k,y)),
    node(R,t,pair(R,t-k)),node(R,b,undefined,pair(R,b+k)),
    node(rr,B,pair(rr+k,B)),node(l,B,undefined,pair(l-k,B)),
    node(x,b,pair(x,b+k)),node(x,t,undefined,pair(x,t-k)),
  ];
  const merged:VectorNode[]=[];
  for(const n of raw){
    const p=merged.at(-1);
    if(p&&p.x===n.x&&p.y===n.y){if(n.out)p.out=n.out;}
    else merged.push(n);
  }
  if(merged.length>1){
    const first=merged[0],last=merged.at(-1)!;
    if(first.x===last.x&&first.y===last.y){if(last.in)first.in=last.in;merged.pop();}
  }
  return merged;
}
function radial(x:number,y:number,w:number,h:number,count:number,innerRatio=1):VectorNode[]{
  return Array.from({length:count},(_,i)=>{
    const angle=i*2*Math.PI/count-Math.PI/2,r=i%2?innerRatio:1;
    // Keep generated endpoints inside their supplied box despite trig round-off.
    const px=Math.min(x+w,Math.max(x,x+(1+Math.cos(angle)*r)*w/2));
    const py=Math.min(y+h,Math.max(y,y+(1+Math.sin(angle)*r)*h/2));
    return node(px,py);
  });
}

/** Creates a closed Vector Forge path. X/Y are the top-left artboard coordinates.
 * Size is a containing box; odd-sided radial shapes need not touch each edge. */
export function makeVectorPrimitive(spec:VectorPrimitiveSpec,style:VectorPrimitiveStyle=STYLES):VectorPath {
  const {x,y,width:w,height:h}=spec;
  if(![x,y,w,h].every(finite)||x<0||y<0||w<1||h<1||x+w>1000||y+h>1000)throw Error('Use a positive size of at least 1 and keep the shape inside the 1000 × 1000 artboard.');
  let name:string,nodes:VectorNode[];
  switch(spec.kind){
    case 'ellipse': name='Ellipse';nodes=ellipse(x,y,w,h);break;
    case 'rectangle': name='Rectangle';nodes=rectangle(x,y,w,h,spec.radius);break;
    case 'polygon': counts(spec.sides,3,48);name='Polygon';nodes=radial(x,y,w,h,spec.sides);break;
    case 'star':
      counts(spec.points,3,24);
      if(!finite(spec.innerRatio)||spec.innerRatio<.05||spec.innerRatio>.95)throw Error('Inner radius must be 5–95% of the outer radius.');
      name='Star';nodes=radial(x,y,w,h,spec.points*2,spec.innerRatio);break;
    default: throw Error('Unknown primitive type.');
  }
  if(![style.fill,style.stroke].every(p=>/^(?:#[0-9a-f]{6}|none)$/i.test(p))||!finite(style.width)||style.width<0||style.width>80)throw Error('Invalid shape style.');
  return {name,closed:true,fill:style.fill,stroke:style.stroke,width:style.width,nodes};
}

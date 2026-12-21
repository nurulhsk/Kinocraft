import type {VectorNode,VectorPath} from './vectorForge';

export type VectorPencilPoint={x:number;y:number};
export type VectorPencilSample={point:VectorPencilPoint;screen:VectorPencilPoint};
export type VectorPencilOptions={spacing?:number;smoothing?:number;stroke?:string;width?:number};
export const VECTOR_PENCIL_MAX_NODES=48;
export const VECTOR_PENCIL_MAX_SAMPLES=1024;
const BOARD=1000,EPS=1e-9,MIN_SCREEN_TRAVEL=5;
const finite=({x,y}:VectorPencilPoint)=>Number.isFinite(x)&&Number.isFinite(y);
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));
const mix=(a:VectorPencilPoint,b:VectorPencilPoint,f:number):VectorPencilPoint=>({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f});
const distance=(a:VectorPencilPoint,b:VectorPencilPoint)=>Math.hypot(a.x-b.x,a.y-b.y);

/** Capture points in time order; decimate old samples instead of silently dropping the stroke end. */
export function appendVectorPencilSample(
  samples:readonly VectorPencilSample[],sample:VectorPencilSample,force=false,
):VectorPencilSample[]{
  if(!finite(sample.point)||!finite(sample.screen))return [...samples];
  const last=samples.at(-1);
  if(last&&(distance(last.screen,sample.screen)<(force?EPS:1.5)))return [...samples];
  const bounded={point:{x:clamp(sample.point.x,0,BOARD),y:clamp(sample.point.y,0,BOARD)},screen:{...sample.screen}};
  if(samples.length<VECTOR_PENCIL_MAX_SAMPLES)return [...samples,bounded];
  return [...samples.filter((_,i)=>i%2===0||i===samples.length-1),bounded];
}

/** Resample by CSS-pixel arc length, retaining exact original model endpoints. */
function resample(samples:readonly VectorPencilSample[],spacing:number):VectorPencilPoint[]{
  const ordered=samples.filter((s,i)=>i===0||distance(s.screen,samples[i-1].screen)>EPS);
  if(ordered.length<2)return [];
  const lengths=[0];
  for(let i=1;i<ordered.length;i++)lengths.push(lengths[i-1]+distance(ordered[i].screen,ordered[i-1].screen));
  const total=lengths.at(-1)!;
  if(!Number.isFinite(total)||total<MIN_SCREEN_TRAVEL)return [];
  const intervals=Math.max(1,Math.min(VECTOR_PENCIL_MAX_NODES-1,Math.ceil(total/spacing)));
  const points:VectorPencilPoint[]=[ordered[0].point];
  let j=1;
  for(let i=1;i<intervals;i++){
    const at=total*i/intervals;
    while(j<lengths.length-1&&lengths[j]<at)j++;
    points.push(mix(ordered[j-1].point,ordered[j].point,(at-lengths[j-1])/(lengths[j]-lengths[j-1])));
  }
  points.push(ordered.at(-1)!.point);
  return points.filter((p,i)=>i===0||distance(p,points[i-1])>EPS);
}

function sharpCorner(previous:VectorPencilPoint,p:VectorPencilPoint,next:VectorPencilPoint){
  const inX=p.x-previous.x,inY=p.y-previous.y,outX=next.x-p.x,outY=next.y-p.y;
  const scale=Math.hypot(inX,inY)*Math.hypot(outX,outY);
  return scale<EPS||(inX*outX+inY*outY)/scale<.45;
}

function boundedHandle(p:VectorPencilPoint,dx:number,dy:number):[number,number]{
  const fx=dx>0?(BOARD-p.x)/dx:dx<0?-p.x/dx:1;
  const fy=dy>0?(BOARD-p.y)/dy:dy<0?-p.y/dy:1;
  const ratio=Math.max(0,Math.min(1,fx,fy));
  return [clamp(p.x+dx*ratio,0,BOARD),clamp(p.y+dy*ratio,0,BOARD)];
}

export function vectorPencilPath(samples:readonly VectorPencilSample[],options:VectorPencilOptions={}):VectorPath|undefined{
  if(!samples.every(s=>finite(s.point)&&finite(s.screen)&&s.point.x>=0&&s.point.x<=BOARD&&s.point.y>=0&&s.point.y<=BOARD))return;
  const spacing=options.spacing??10, smoothing=options.smoothing??.4;
  if(!Number.isFinite(spacing)||spacing<2||!Number.isFinite(smoothing)||smoothing<0||smoothing>1)return;
  const raw=resample(samples,spacing);
  if(raw.length<2)return;
  const points=raw.map((p,i)=>{
    if(i===0||i===raw.length-1||sharpCorner(raw[i-1],p,raw[i+1]))return p;
    return mix(p,mix(raw[i-1],raw[i+1],.5),smoothing);
  });
  const nodes:VectorNode[]=points.map((p,i)=>{
    if(smoothing===0)return {...p};
    const before=points[i-1],after=points[i+1];
    if(before&&after&&sharpCorner(before,p,after))return {...p};
    const a=before??p,b=after??p;
    const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
    if(length<EPS)return {...p};
    const factor=(.2+smoothing*.18)/length;
    const behind=before?distance(before,p)*factor:0,ahead=after?distance(p,after)*factor:0;
    return {...p,...(before&&{in:boundedHandle(p,-dx*behind,-dy*behind)}),
      ...(after&&{out:boundedHandle(p,dx*ahead,dy*ahead)})};
  });
  const stroke=options.stroke??'#66e0c2',width=options.width??8;
  if(!/^#[\da-f]{6}$/i.test(stroke)||!Number.isFinite(width)||width<=0||width>80)return;
  return {name:'Pencil stroke',nodes,closed:false,fill:'none',stroke,width};
}

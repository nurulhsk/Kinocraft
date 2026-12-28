import type {VectorDocument,VectorPath} from './vectorDocument';
/** One source-validated polyline; normalized key times match existing
 * editable tracer x/y motion-track vertex times. No routes inferred here. */
export interface RouteReveal {pointTimes:number[];}
type Point=[number,number];
const n='[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
const command=new RegExp('([ML])\\s*('+n+')\\s+('+n+')','g');
function pointsFromPath(d:string):Point[]|undefined{
 const out:Point[]=[];let i=0;
 for(const match of d.matchAll(command)){
  if(d.slice(i,match.index).trim()||match[1]!==(!out.length?'M':'L'))return;
  const p:[number,number]=[Number(match[2]),Number(match[3])];
  if(!p.every(Number.isFinite)||out.length>=64||out.length&&p[0]===out[out.length-1][0]&&p[1]===out[out.length-1][1])return;
  out.push(p);i=(match.index??0)+match[0].length;
 }
 if(d.slice(i).trim()||out.length<2)return;
 return out;
}
function routePoints(doc:VectorDocument|undefined,reveal:RouteReveal|undefined):Point[]|undefined{
 if(!doc||!reveal||!Array.isArray(reveal.pointTimes)||doc.paths.length<1||doc.paths.length>4)return;
 const first=doc.paths[0],points=pointsFromPath(first.d);
 if(!points||points.length!==reveal.pointTimes.length)return;
 if(doc.paths.some(p=>p.d!==first.d||p.fill!=='none'||p.stroke==='none'||!(p.strokeWidth>0)))return;
 const [x,y,w,h]=doc.viewBox;
 if(!points.every(p=>p[0]>=x-.001&&p[0]<=x+w+.001&&p[1]>=y-.001&&p[1]<=y+h+.001))return;
 if(!reveal.pointTimes.every((t,i,a)=>Number.isFinite(t)&&t>=0&&t<=1&&(i===0||t>a[i-1])))return;
 return points;
}
export function validRouteReveal(doc:VectorDocument|undefined,reveal:RouteReveal|undefined):boolean{return Boolean(routePoints(doc,reveal));}
const fmt=(n:number)=>String(Math.round(n*1e5)/1e5);
/** The editable document is immutable. Both native preview SVG and
 * Canvas export draw the identical truncated geometry at given time. */
export function routeRevealDocument(doc:VectorDocument,reveal:RouteReveal,progress:number):VectorDocument|null{
 const pts=routePoints(doc,reveal);if(!pts||!Number.isFinite(progress))return doc;
 const times=reveal.pointTimes;if(progress<=times[0])return null;
 if(progress>=times[times.length-1])return doc;
 let i=1;while(i<times.length-1&&progress>=times[i])i++;
 const f=(progress-times[i-1])/(times[i]-times[i-1]);
 const a=pts[i-1],b=pts[i],head:Point=[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
 const prefix=[...pts.slice(0,i),head],d='M '+prefix.map(p=>fmt(p[0])+' '+fmt(p[1])).join(' L ');
 return {...doc,paths:doc.paths.map((p:VectorPath)=>({...p,d}))};
}

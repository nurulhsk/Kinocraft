import { GEO_BOUNDARIES, type GeoPoint } from '../data/geoBoundaries';
import { parseCSV, dataRevealEase } from './dataMotion';
export const GEO_GRAPHICS=[
 ['gm-highlight','GeoMotion · Country spotlight','Education','Animated country highlighting on a world map'],
 ['gm-route','GeoMotion · Global routes','Education','Animated connections between geographic coordinates'],
 ['gm-choropleth','GeoMotion · Country data comparison','Education','Color countries by supplied numeric values'],
 ['gm-flow','GeoMotion · Weighted migration flows','Education','Animated directional connections weighted by supplied values'],
 ['gm-markers','GeoMotion · Location markers','Education','Sequential geographic location reveals'],
] as const;
export type GeoKind=typeof GEO_GRAPHICS[number][0];
export interface GeoMotionData {title:string;csv:string;duration:number;labels:boolean;landColor:string;zoom:number;centerLon:number;centerLat:number; oceanColor?:string; borderColor?:string; unit?:string; simultaneous?:boolean; routeWidth?:number; markerSize?:number}
export const defaultGeo=(kind?:string):GeoMotionData=>({title:'Illustrative geography',duration:4,labels:true,landColor:'#536779',zoom:1,centerLon:0,centerLat:0,csv:kind==='gm-choropleth'?'country,value\nIndia,25\nBrazil,50\nJapan,75':kind==='gm-flow'?'label,fromLon,fromLat,toLon,toLat,value\nExample flow,88.36,22.57,103.82,1.35,50\nExample flow,-74.01,40.71,-0.13,51.51,100':kind==='gm-route'?'label,fromLon,fromLat,toLon,toLat\nExample route,88.36,22.57,103.82,1.35\nExample route,-74.01,40.71,-0.13,51.51':kind==='gm-markers'?'label,longitude,latitude\nKolkata,88.36,22.57\nLondon,-0.13,51.51\nNew York,-74.01,40.71':'country\nIndia\nBrazil\nJapan'});
export function readGeo(kind:GeoKind,csv:string){
 const [header,...rows]=parseCSV(csv); if(rows.length>40)throw Error('Maximum 40 entries');
 const coord=(v:string,limit:number)=>{const n=Number(v);if(!v||!Number.isFinite(n)||Math.abs(n)>limit)throw Error('Invalid coordinate: '+v);return n;};
 const label=(v:string)=>{if(!v||v.length>100)throw Error('Labels must be 1–100 characters');return v;};
 const country=(name:string)=>{const q=name.toLowerCase();const matches=GEO_BOUNDARIES.filter(([n,iso])=>n.toLowerCase()===q||(iso!=='-99'&&iso.toLowerCase()===q));if(matches.length!==1)throw Error('Unknown or ambiguous country: '+name);return matches[0][0];};
 const value=(v:string)=>{const n=Number(v);if(!v||!Number.isFinite(n)||n<0||n>1e15)throw Error('Expected nonnegative finite value');return n;};
 if(kind==='gm-highlight'){if(header.length!==1)throw Error('Expected country');return {type:'highlight' as const,entries:rows.map(([name])=>country(name))};}
 if(kind==='gm-choropleth'){if(header.join(',').toLowerCase()!=='country,value')throw Error('Expected country,value');const entries=rows.map(([name,v])=>({country:country(name),value:value(v)}));if(new Set(entries.map(e=>e.country)).size!==entries.length)throw Error('Duplicate country');return {type:'choropleth' as const,entries};}
 if(kind==='gm-route'||kind==='gm-flow'){if(header.length!==(kind==='gm-flow'?6:5))throw Error('Expected label,fromLon,fromLat,toLon,toLat'+(kind==='gm-flow'?',value':''));return {type:'route' as const,entries:rows.map(([name,x,y,a,b,v])=>({label:label(name),from:[coord(x,180),coord(y,90)] as GeoPoint,to:[coord(a,180),coord(b,90)] as GeoPoint,value:kind==='gm-flow'?value(v):undefined}))};}
 if(header.length!==3)throw Error('Expected label,longitude,latitude');return {type:'markers' as const,entries:rows.map(([name,x,y])=>({label:label(name),point:[coord(x,180),coord(y,90)] as GeoPoint}))};
}
/** Great-circle route samples (spherical slerp), not a straight
 * lat/lon line: New York–London used to dip through latitude 46 at
 * mid-Atlantic where the real shortest path arcs north to ~52.4, so
 * the drawn route crossed the wrong ocean. Longitude is unwrapped
 * relative to `from` so antimeridian routes stay continuous for the
 * equirectangular projection and its ±360 offsets; endpoints exact.
 * Near-antipodal pairs have no unique great circle, so they keep the
 * old linear path rather than picking an arbitrary arc. */
export function routePoints(from:GeoPoint,to:GeoPoint){
 const delta=((to[0]-from[0]+540)%360)-180;
 const rad=Math.PI/180;
 const vec=([lon,lat]:GeoPoint)=>{const lo=lon*rad,la=lat*rad;return [Math.cos(la)*Math.cos(lo),Math.cos(la)*Math.sin(lo),Math.sin(la)] as const;};
 const a=vec(from),b=vec(to);
 const dot=Math.max(-1,Math.min(1,a[0]*b[0]+a[1]*b[1]+a[2]*b[2]));
 const omega=Math.acos(dot),sinOmega=Math.sin(omega);
 return Array.from({length:41},(_,i):GeoPoint=>{
  const f=i/40;
  if(i===0)return [from[0],from[1]];
  if(i===40)return [to[0]+360*Math.round((from[0]+delta-to[0])/360),to[1]];
  if(sinOmega<1e-6)return [from[0]+delta*f,from[1]+(to[1]-from[1])*f];
  const ka=Math.sin((1-f)*omega)/sinOmega,kb=Math.sin(f*omega)/sinOmega;
  const x=ka*a[0]+kb*b[0],y=ka*a[1]+kb*b[1],z=ka*a[2]+kb*b[2];
  const lat=Math.asin(Math.max(-1,Math.min(1,z)))/rad;
  let lon=Math.atan2(y,x)/rad;
  lon=from[0]+(((lon-from[0]+540)%360)-180);
  return [lon,lat];
 });
}
/** Fractional head position along a route. The draw used to floor the
 * reveal to one of 41 sample points, so the route head and its marker
 * jumped a whole segment (about 1.4 canvas units on a Kolkata–London
 * route) then held for several 60fps frames — stepping, not gliding.
 * Interpolating the fractional segment makes head motion continuous;
 * endpoints stay exact. */
export function routeHead(points:GeoPoint[],f:number):GeoPoint{
 const g=Math.max(0,Math.min(1,Number.isFinite(f)?f:0));
 if(g===0)return points[0];
 if(g===1)return points[points.length-1];
 const u=g*(points.length-1);
 const i=Math.min(points.length-2,Math.floor(u)),v=u-i;
 const a=points[i],b=points[i+1];
 return [a[0]+(b[0]-a[0])*v,a[1]+(b[1]-a[1])*v];
}
/** Route mark onset. The head marker, its label, the flow arrow and
 * the origin marker used to draw at full alpha on the first frame a
 * route's reveal turned positive — mid-layer for every sequential
 * route after the first, so the label popped in whole while the line
 * was still a stub at the origin. Marks now ignite over the first 30%
 * of the route's own time slot with the same raised cosine: alpha
 * exactly 0 at route start, zero slope there, exactly 1 once the
 * route is underway; the line itself stays solid ink throughout. */
export function routeMarkAlpha(raw:number){return dataRevealEase((Number.isFinite(raw)?raw:0)/.3);}
/** Route arrival onset, the mirror of routeMarkAlpha. The destination
 * marker used to fade in across the whole journey (alpha = reveal),
 * so a ghost dot sat at the destination from the first frames — half
 * opaque mid-journey, competing with the travelling head and claiming
 * arrival long before the line got there. It now ignites over the
 * last 30% of the route's own slot as the head closes in: exactly 0
 * until then, zero slope at ignition, exactly 1 on arrival. */
export function routeArrivalAlpha(raw:number){return dataRevealEase(((Number.isFinite(raw)?raw:0)-.7)/.3);}
/** Flow arrow geometry. The arrowhead is a fixed 5 canvas units, but
 * its direction used to come from a tail point a fixed 2.5% of the
 * route behind the head — only 0.41 units back on Kolkata–Singapore
 * and 1.26 on New York–London, so a 5-unit arrowhead swung on a
 * sub-unit chord, overshot the origin while the line was a stub,
 * and on a short route was several times the whole route. The tail
 * now sits a fixed 5 units behind the head measured along the
 * route (or at the origin when less has been drawn), and the
 * arrowhead scales with how much route exists behind it, so it
 * grows with the stub and never extends past the origin. */
export function routeArrow(points:GeoPoint[],f:number,pxPerDegree:number):{tail:GeoPoint;scale:number}{
 const head=routeHead(points,f);
 const g=Math.max(0,Math.min(1,Number.isFinite(f)?f:0));
 const px=Number.isFinite(pxPerDegree)&&pxPerDegree>0?pxPerDegree:.63;
 if(g===0)return {tail:head,scale:0};
 const u=g*(points.length-1),i=Math.min(points.length-2,Math.floor(u));
 const drawn=[...points.slice(0,i+1),head];
 let remaining=5/px;
 for(let k=drawn.length-1;k>0;k--){
  const a=drawn[k],b=drawn[k-1];
  const seg=Math.hypot(a[0]-b[0],a[1]-b[1]);
  if(seg>=remaining){
   const v=seg===0?0:remaining/seg;
   return {tail:[a[0]+(b[0]-a[0])*v,a[1]+(b[1]-a[1])*v],scale:1};
  }
  remaining-=seg;
 }
 return {tail:points[0],scale:Math.max(0,1-remaining*px/5)};
}
/** Layer-alpha truth, same as drawDataMotion: highlight, choropleth
 * and marker alphas multiply the caller's ctx.globalAlpha instead of
 * replacing it, so a fading layer fades its map marks in export
 * exactly as the preview's CSS fade does. */
export function drawGeoMotion(ctx:CanvasRenderingContext2D,kind:GeoKind,t:number,style:{color?:string;secondaryColor?:string;geoMotion?:GeoMotionData}){
 const d=style.geoMotion??defaultGeo(kind),p=style.color||'#80d4c7',s=style.secondaryColor||'#f3b866';const clamp=(v:number,min:number,max:number,fallback:number)=>Math.max(min,Math.min(max,Number.isFinite(v)?v:fallback));
 const progress=clamp(t/clamp(d.duration,.25,60,4),0,1,0),zoom=clamp(d.zoom,1,6,1),cx=clamp(d.centerLon,-180,180,0),cy=clamp(d.centerLat,-90,90,0);const project=([lon,lat]:GeoPoint):GeoPoint=>[120+(lon-cx)*.63*zoom,84-(lat-cy)*.63*zoom];
 const text=(v:string,x:number,y:number,c='#e2e8f0',max=220)=>{ctx.fillStyle=c;ctx.font='7px sans-serif';ctx.textAlign='center';ctx.fillText(v,x,y,max);};
 ctx.fillStyle=d.oceanColor||'#13232f';ctx.fillRect(3,19,234,130);ctx.save();ctx.beginPath();ctx.rect(3,19,234,130);ctx.clip();
 let data:ReturnType<typeof readGeo>;try{data=readGeo(kind,d.csv);}catch{ctx.restore();text('Invalid geographic data — edit in Inspector',120,80);return;}
 const revealAt=(i:number,n:number)=>dataRevealEase(d.simultaneous?progress:progress*n-i);
 const maxValue=data.type==='choropleth'?Math.max(0,...data.entries.map(e=>e.value)):data.type==='route'?Math.max(0,...data.entries.map(e=>e.value??0)):0;
 const format=(v:number)=>Number(v.toPrecision(4)).toLocaleString('en-US')+(d.unit?' '+d.unit:'');
 const path=(pts:GeoPoint[],offset=0)=>{pts.forEach(([x,y],i)=>{const [a,b]=project([x+offset,y]);i?ctx.lineTo(a,b):ctx.moveTo(a,b);});};
 for(const offset of [-360,0,360]){
 for(const [name,,polys] of GEO_BOUNDARIES){const index=data.type==='highlight'?data.entries.indexOf(name):-1;const reveal=index<0?0:revealAt(index,data.entries.length);const entry=data.type==='choropleth'?data.entries.find(e=>e.country===name):undefined;
 for(const rings of polys){ctx.beginPath();for(const ring of rings){path(ring,offset);ctx.closePath();}ctx.fillStyle=d.landColor||'#536779';ctx.fill('evenodd');if(reveal>0){ctx.save();ctx.globalAlpha*=reveal;ctx.fillStyle=p;ctx.fill('evenodd');ctx.restore();}if(entry){ctx.save();ctx.globalAlpha*=dataRevealEase(progress)*(.12+.88*entry.value/(maxValue||1));ctx.fillStyle=p;ctx.fill('evenodd');ctx.restore();}ctx.strokeStyle=d.borderColor||'#283c49';ctx.lineWidth=.25;ctx.stroke();}}
 const marker=(point:GeoPoint,name:string,alpha:number)=>{if(alpha<=0)return;const [x,y]=project([point[0]+offset,point[1]]);ctx.save();ctx.globalAlpha*=alpha;ctx.beginPath();ctx.arc(x,y,clamp(d.markerSize??2.8,1,7,2.8),0,Math.PI*2);ctx.fillStyle=s;ctx.fill();if(d.labels)text(name,x,y-5,'#f1f5f9',80);ctx.restore();};
 if(data.type==='markers')data.entries.forEach((m,i)=>marker(m.point,m.label,revealAt(i,data.entries.length)));
 if(data.type==='route')data.entries.forEach((r,i)=>{if(r.value===0)return;const raw=d.simultaneous?progress:progress*data.entries.length-i,f=revealAt(i,data.entries.length),mark=routeMarkAlpha(raw),points=routePoints(r.from,r.to),n=Math.floor(f*40),head=routeHead(points,f);if(f>0){ctx.beginPath();path([...points.slice(0,n+1),head],offset);ctx.strokeStyle=p;ctx.lineWidth=clamp(d.routeWidth??1.4,.5,5,1.4)*(r.value===undefined?1:.35+1.65*r.value/(maxValue||1));ctx.stroke();marker(head,r.label+(r.value===undefined?'':' · '+format(r.value)),mark);if(kind==='gm-flow'&&f>0){const [x,y]=project([head[0]+offset,head[1]]),arrow=routeArrow(points,f,.63*zoom),[a,b]=project([arrow.tail[0]+offset,arrow.tail[1]]),angle=Math.atan2(y-b,x-a),size=5*arrow.scale;if(size>.01){ctx.save();ctx.globalAlpha*=mark;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-size*Math.cos(angle-.5),y-size*Math.sin(angle-.5));ctx.lineTo(x-size*Math.cos(angle+.5),y-size*Math.sin(angle+.5));ctx.closePath();ctx.fillStyle=p;ctx.fill();ctx.restore();}}}marker(r.from,'',mark);marker(r.to,'',routeArrivalAlpha(raw));});
 }
 ctx.restore();text(d.title,120,12);if(data.type==='choropleth'){text('Low 0 — High '+format(maxValue)+' · No data: base land',120,158,s);}else if(data.type==='highlight'&&d.labels)text(data.entries.slice(0,Math.ceil((d.simultaneous&&progress>0?1:progress)*data.entries.length)).join(' · '),120,158,s);else text('Generalized map · illustrative connections',120,158,'#a8b8c5');
}

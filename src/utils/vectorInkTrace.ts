import type {VectorGraphic} from './vectorForge';

export const TRACE_MAX_EDGE=256;
export const TRACE_PNG_MAX_EDGE=2048;
export const TRACE_FILE_MAX_BYTES=4*1024*1024;
const MAX_CONTOURS=40,MAX_POINTS=48;
type Point=readonly [number,number];
type Pixels={width:number;height:number;data:Uint8ClampedArray};
export type InkTraceOptions={
 thresholdMode:'alpha'|'dark'|'light';
 alphaThreshold:number;luminanceThreshold:number;minimumArea:number;simplification:number;
 output:'silhouette'|'outlines';
};
export type InkTraceResult={graphic:VectorGraphic;kept:number;holes:number;skipped:number;width:number;height:number};
type Edge={from:number;to:number;direction:number};

function integer(value:number,min:number,max:number,label:string):number{
 if(!Number.isInteger(value)||value<min||value>max)throw Error(`${label} must be ${min}–${max}.`);
 return value;
}
function maskFor({width,height,data}:Pixels,o:InkTraceOptions){
 integer(width,1,TRACE_MAX_EDGE,'Trace width');integer(height,1,TRACE_MAX_EDGE,'Trace height');
 if(!(data instanceof Uint8ClampedArray)||data.length!==width*height*4)throw Error('Invalid RGBA input to trace.');
 if(!['alpha','dark','light'].includes(o.thresholdMode))throw Error('Choose an alpha or luminance threshold.');
 integer(o.alphaThreshold,1,255,'Minimum alpha');integer(o.luminanceThreshold,0,255,'Luminance threshold');
 const mask=new Uint8Array(width*height);
 for(let i=0;i<mask.length;i++){
  const j=i*4;if(data[j+3]<o.alphaThreshold)continue;
  const luminance=(2126*data[j]+7152*data[j+1]+722*data[j+2])/10000;
  mask[i]=Number(o.thresholdMode==='alpha'||(o.thresholdMode==='dark'?luminance<=o.luminanceThreshold:luminance>=o.luminanceThreshold));
 }
 return mask;
}
function boundaries(mask:Uint8Array,width:number,height:number):Point[][]{
 const edges:Edge[]=[],stride=width+1,byFrom=new Map<number,number[]>();
 const present=(x:number,y:number)=>x>=0&&y>=0&&x<width&&y<height&&mask[y*width+x]>0;
 function add(from:number,to:number,direction:number){
  const index=edges.length;edges.push({from,to,direction});
  const existing=byFrom.get(from);if(existing)existing.push(index);else byFrom.set(from,[index]);
 }
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  if(!present(x,y))continue;
  const a=y*stride+x,b=a+1,c=b+stride,d=a+stride;
  if(!present(x,y-1))add(a,b,0);
  if(!present(x+1,y))add(b,c,1);
  if(!present(x,y+1))add(c,d,2);
  if(!present(x-1,y))add(d,a,3);
 }
 const used=new Uint8Array(edges.length),output:Point[][]=[];
 const turns=[1,0,3,2]; // right, straight, left, reverse. Corner-touching pixels remain separate.
 for(let seed=0;seed<edges.length;seed++){
  if(used[seed])continue;
  const start=edges[seed].from,points:Point[]=[];
  let index=seed;
  while(true){
   const e=edges[index];
   used[index]=1;points.push([e.from%stride,Math.floor(e.from/stride)]);
   if(e.to===start)break;
   const candidates=byFrom.get(e.to)??[];
   let next:number|undefined;
   for(const turn of turns){
    next=candidates.find(j=>!used[j]&&(edges[j].direction-e.direction+4)%4===turn);
    if(next!==undefined)break;
   }
   if(next===undefined)throw Error('Unable to close a pixel contour; no partial result was created.');
   index=next;
  }
  output.push(points);
 }
 return output;
}
function signedArea(path:Point[]){
 let value=0;
 for(let i=0;i<path.length;i++){
  const [x,y]=path[i],[xx,yy]=path[(i+1)%path.length];value+=x*yy-xx*y;
 }
 return value/2;
}
const cross=(a:Point,b:Point,c:Point)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const square=(a:Point,b:Point)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
function distanceSquared(p:Point,a:Point,b:Point){
 const span=square(a,b);
 if(!span)return square(p,a);
 const t=Math.min(1,Math.max(0,((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/span));
 return (p[0]-a[0]-(b[0]-a[0])*t)**2+(p[1]-a[1]-(b[1]-a[1])*t)**2;
}
function simplify(path:Point[],tolerance:number):Point[]{
 const corners=path.filter((p,i)=>cross(path[(i-1+path.length)%path.length],p,path[(i+1)%path.length])!==0);
 if(corners.length<3)throw Error('A traced contour did not contain a closed area.');
 let split=1;
 for(let i=2;i<corners.length;i++)if(square(corners[0],corners[i])>square(corners[0],corners[split]))split=i;
 const chain=[...corners,corners[0]],kept=new Set([0,split]),queue:[number,number][]=[[0,split],[split,corners.length]];
 while(queue.length){
  const [a,b]=queue.pop()!;
  let winner=-1,best=tolerance*tolerance;
  for(let i=a+1;i<b;i++){
   const distance=distanceSquared(chain[i],chain[a],chain[b]);
   if(distance>best){winner=i;best=distance;}
  }
  if(winner<0)continue;
  kept.add(winner);
  if(kept.size>MAX_POINTS)throw Error('A contour needs more than 48 points. Increase simplification and trace again.');
  queue.push([a,winner],[winner,b]);
 }
 if(kept.size<3){
  let third=1,best=-1;
  for(let i=1;i<corners.length;i++)if(i!==split){
   const candidate=Math.abs(cross(corners[0],corners[split],corners[i]));
   if(candidate>best){best=candidate;third=i;}
  }
  kept.add(third);
 }
 return corners.filter((_,index)=>kept.has(index));
}

export function traceVectorInk(pixels:Pixels,options:InkTraceOptions):InkTraceResult{
 const {width,height}=pixels,mask=maskFor(pixels,options);
 integer(options.minimumArea,1,10000,'Minimum region area');
 if(!Number.isFinite(options.simplification)||options.simplification<0||options.simplification>12)
  throw Error('Simplification must be 0–12 trace pixels.');
 if(options.output!=='silhouette'&&options.output!=='outlines')throw Error('Choose silhouettes or outlines.');
 const loops=boundaries(mask,width,height).map(points=>({points,area:signedArea(points)}));
 const kept=loops.filter(item=>Math.abs(item.area)>=options.minimumArea&&(options.output==='outlines'||item.area>0))
  .sort((a,b)=>Math.abs(b.area)-Math.abs(a.area));
 if(!kept.length)throw Error('No shapes passed these thresholds. Adjust the alpha or luminance and trace again.');
 if(kept.length>MAX_CONTOURS)throw Error('More than 40 contours were found. Raise minimum region area or simplify the image.');
 const scale=900/Math.max(width,height),ox=(1000-width*scale)/2,oy=(1000-height*scale)/2;
 const graphic:VectorGraphic={title:'Traced ink',paths:kept.map((item,index)=>({
  name:`${item.area<0?'Hole outline':options.output==='silhouette'?'Silhouette':'Outline'} ${index+1}`,
  closed:true,fill:options.output==='silhouette'?'#172635':'none',stroke:options.output==='silhouette'?'none':'#172635',
  width:options.output==='silhouette'?0:5,
  nodes:simplify(item.points,options.simplification).map(([x,y])=>({x:Math.round((ox+x*scale)*100)/100,y:Math.round((oy+y*scale)*100)/100})),
 }))};
 return {graphic,kept:kept.length,holes:kept.filter(item=>item.area<0).length,skipped:loops.length-kept.length,width,height};
}

/** Verify a small static PNG before browser decoding. Chunk lengths are parsed without decoding contents. */
export function readStaticTracePng(bytes:Uint8Array):{width:number;height:number}{
 if(bytes.byteLength>TRACE_FILE_MAX_BYTES)throw Error('Use a PNG up to 4 MiB.');
 const signature=[137,80,78,71,13,10,26,10];
 if(bytes.byteLength<45||!signature.every((v,i)=>bytes[i]===v))throw Error('Choose a valid static PNG, not SVG or another image format.');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const chunkType=(offset:number)=>String.fromCharCode(...bytes.subarray(offset+4,offset+8));
 if(view.getUint32(8)!==13||chunkType(8)!=='IHDR')throw Error('PNG header is invalid.');
 const width=view.getUint32(16),height=view.getUint32(20);
 integer(width,1,TRACE_PNG_MAX_EDGE,'PNG width');integer(height,1,TRACE_PNG_MAX_EDGE,'PNG height');
 let foundData=false;
 for(let offset=8;offset+12<=bytes.length;){
  const length=view.getUint32(offset),end=offset+12+length;
  if(end>bytes.length)throw Error('PNG contains an incomplete chunk.');
  const type=chunkType(offset);
  if(type==='acTL'||type==='fcTL'||type==='fdAT')throw Error('Animated PNGs are not supported. Save a single still first.');
  if(type==='IDAT')foundData=true;
  if(type==='IEND'&&length===0&&end===bytes.length&&foundData)return {width,height};
  offset=end;
 }
 throw Error('PNG is missing image data or its end marker.');
}

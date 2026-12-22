import {MAX_VECTOR_PATHS} from './vectorLimits';
import {MAX_VECTOR_COMPOUND_NODES,MAX_VECTOR_CONTOURS,validateVectorGraphic,type VectorGraphic,type VectorNode,type VectorPath} from './vectorForge';
import {TRACE_MAX_EDGE,traceVectorInk} from './vectorInkTrace';

export type ColorTracePixels={width:number;height:number;data:Uint8ClampedArray};
export type ColorTraceOptions={maxColors:number;alphaThreshold:number;simplification:number};
type HistogramColor={rgb:number;channels:readonly [number,number,number];count:number};
type Box={samples:HistogramColor[];population:number;channel:number;range:number};
export type QuantizedColors={palette:{hex:string;pixels:number}[];labels:Int8Array};
export type ColorTraceResult={graphic:VectorGraphic;palette:QuantizedColors['palette'];holes:number;quantizedRgba:Uint8ClampedArray};

function channels(value:number):[number,number,number]{return [value>>>16,(value>>>8)&255,value&255];}
function hex(value:number){return '#'+value.toString(16).padStart(6,'0');}
const distance=(a:readonly number[],b:readonly number[])=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
function box(samples:HistogramColor[]):Box{
 let population=0;
 const high=[0,0,0],low=[255,255,255];
 for(const p of samples){
  population+=p.count;
  for(let i=0;i<3;i++){high[i]=Math.max(high[i],p.channels[i]);low[i]=Math.min(low[i],p.channels[i]);}
 }
 const ranges=high.map((v,i)=>v-low[i]);
 const range=Math.max(...ranges);
 return {samples,population,channel:ranges.indexOf(range),range};
}
function representative(bucket:Box):number{
 const mean=[0,0,0];
 for(const sample of bucket.samples)for(let i=0;i<3;i++)mean[i]+=sample.channels[i]*sample.count/bucket.population;
 let best=bucket.samples[0],bestDistance=distance(best.channels,mean);
 for(const sample of bucket.samples){
  const d=distance(sample.channels,mean);
  if(d<bestDistance-1e-8||Math.abs(d-bestDistance)<=1e-8&&sample.rgb<best.rgb){best=sample;bestDistance=d;}
 }
 return best.rgb;
}

/** Weighted median cut, followed by nearest actual source color. All alpha-rejected pixels are -1. */
export function quantizeFlatTraceColors(input:ColorTracePixels,options:Pick<ColorTraceOptions,'maxColors'|'alphaThreshold'>):QuantizedColors{
 const {width,height,data}=input;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>TRACE_MAX_EDGE||height>TRACE_MAX_EDGE||
    !(data instanceof Uint8ClampedArray)||data.length!==width*height*4)throw Error('Color trace needs a valid RGBA grid with a maximum edge of 256 pixels.');
 if(!Number.isInteger(options.maxColors)||options.maxColors<2||options.maxColors>6)throw Error('Choose a palette limit between 2 and 6 colors.');
 if(!Number.isInteger(options.alphaThreshold)||options.alphaThreshold<1||options.alphaThreshold>255)throw Error('Minimum alpha must be 1–255.');
 const counts=new Map<number,number>();
 const sampleAt=(i:number)=>(data[i*4]<<16)|(data[i*4+1]<<8)|data[i*4+2];
 for(let i=0;i<width*height;i++){
  if(data[i*4+3]<options.alphaThreshold)continue;
  const rgb=sampleAt(i);counts.set(rgb,(counts.get(rgb)??0)+1);
 }
 if(!counts.size)throw Error('No opaque colors passed the alpha threshold.');
 const buckets=[box([...counts].sort((a,b)=>a[0]-b[0]).map(([rgb,count])=>({rgb,count,channels:channels(rgb)})))];
 while(buckets.length<options.maxColors){
  let best=-1,bestScore=0;
  for(let i=0;i<buckets.length;i++){
   const b=buckets[i],score=b.population*b.range*b.range;
   if(b.samples.length>1&&score>bestScore){best=i;bestScore=score;}
  }
  if(best<0)break;
  const selected=buckets[best],sorted=[...selected.samples].sort((a,b)=>a.channels[selected.channel]-b.channels[selected.channel]||a.rgb-b.rgb);
  let cut=1,pop=sorted[0].count;
  while(cut<sorted.length-1&&pop<selected.population/2){pop+=sorted[cut].count;cut++;}
  buckets.splice(best,1,box(sorted.slice(0,cut)),box(sorted.slice(cut)));
 }
 const reps=buckets.map(representative).sort((a,b)=>a-b),paletteChannels=reps.map(channels);
 const population=new Array<number>(reps.length).fill(0),lookup=new Map<number,number>();
 for(const [value,count] of counts){
  const from=channels(value);
  let best=0,score=distance(from,paletteChannels[0]);
  for(let i=1;i<reps.length;i++){
   const candidate=distance(from,paletteChannels[i]);
   if(candidate<score){best=i;score=candidate;}
  }
  population[best]+=count;lookup.set(value,best);
 }
 const order=reps.map((_,i)=>i).sort((a,b)=>population[b]-population[a]||reps[a]-reps[b]);
 const remap=new Map(order.map((old,index)=>[old,index]));
 const labels=new Int8Array(width*height);labels.fill(-1);
 for(let i=0;i<labels.length;i++)
  if(data[i*4+3]>=options.alphaThreshold)labels[i]=remap.get(lookup.get(sampleAt(i))!)!;
 return {palette:order.map(i=>({hex:hex(reps[i]),pixels:population[i]})),labels};
}

const orient=(a:VectorNode,b:VectorNode,c:VectorNode)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const on=(a:VectorNode,b:VectorNode,p:VectorNode)=>Math.abs(orient(a,b,p))<1e-7&&
 p.x>=Math.min(a.x,b.x)-1e-7&&p.x<=Math.max(a.x,b.x)+1e-7&&p.y>=Math.min(a.y,b.y)-1e-7&&p.y<=Math.max(a.y,b.y)+1e-7;
function meeting(a:VectorNode,b:VectorNode,c:VectorNode,d:VectorNode){
 if(on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b))return true;
 return ((orient(a,b,c)>0)!==(orient(a,b,d)>0))&&((orient(c,d,a)>0)!==(orient(c,d,b)>0));
}
function strictInside(loop:VectorNode[],p:VectorNode){
 let inside=false;
 for(let i=0;i<loop.length;i++){
  const a=loop[i],b=loop[(i+1)%loop.length];
  if(on(a,b,p))return false;
  if((a.y>p.y)!==(b.y>p.y)&&(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x>p.x)inside=!inside;
 }
 return inside;
}
function loopsTouch(a:VectorNode[],b:VectorNode[]){
 return a.some((p,i)=>b.some((q,j)=>meeting(p,a[(i+1)%a.length],q,b[(j+1)%b.length])));
}
function loopCrossesItself(loop:VectorNode[]){
 return loop.some((p,i)=>loop.some((q,j)=>j>i+1&&!(i===0&&j===loop.length-1)&&meeting(p,loop[(i+1)%loop.length],q,loop[(j+1)%loop.length])));
}
function loopArea(loop:VectorNode[]){
 return Math.abs(loop.reduce((total,a,i)=>{const b=loop[(i+1)%loop.length];return total+a.x*b.y-a.y*b.x;},0))/2;
}

export function traceFlatVectorColors(pixels:ColorTracePixels,options:ColorTraceOptions):ColorTraceResult{
 const {width,height}=pixels,quantized=quantizeFlatTraceColors(pixels,options);
 const {labels,palette}=quantized;
 const paths:VectorPath[]=[];let holes=0;
 const quantizedRgba=new Uint8ClampedArray(pixels.data.length);
 for(let colorIndex=0;colorIndex<palette.length;colorIndex++){
  const color=palette[colorIndex].hex,rgb=channels(parseInt(color.slice(1),16));
  const data=new Uint8ClampedArray(pixels.data.length);
  for(let i=0;i<labels.length;i++)if(labels[i]===colorIndex){
   data[i*4+3]=255;quantizedRgba.set([...rgb,255],i*4);
  }
  const trace=traceVectorInk({width,height,data},{
   thresholdMode:'alpha',alphaThreshold:1,luminanceThreshold:128,minimumArea:1,simplification:options.simplification,output:'outlines',
  });
  const outer=trace.graphic.paths.filter(path=>!path.name.startsWith('Hole outline'))
   .map(path=>({nodes:path.nodes,area:loopArea(path.nodes),holes:[] as VectorNode[][]}));
  const inner=trace.graphic.paths.filter(path=>path.name.startsWith('Hole outline')).map(p=>p.nodes);
  if([...outer.map(o=>o.nodes),...inner].some(loop=>loopArea(loop)<1e-7||loopCrossesItself(loop)))
   throw Error('A color contour overlaps itself. Lower simplification or use a simpler logo.');
  for(const hole of inner){
   const parent=outer.filter(candidate=>hole.every(point=>strictInside(candidate.nodes,point))&&!loopsTouch(candidate.nodes,hole))
    .sort((a,b)=>a.area-b.area)[0];
   if(!parent||parent.holes.some(other=>loopsTouch(other,hole)||strictInside(other,hole[0])||strictInside(hole,other[0])))
    throw Error('A color hole cannot be drawn safely. Lower simplification or try a simpler logo.');
   parent.holes.push(hole);holes++;
  }
  for(const [j,o] of outer.entries()){
   const contours=[o.nodes,...o.holes];
   if(contours.length>MAX_VECTOR_CONTOURS||contours.reduce((n,loop)=>n+loop.length,0)>MAX_VECTOR_COMPOUND_NODES)
    throw Error('A color region exceeds the editable compound-path limit. Try a simpler logo or more simplification.');
   if(paths.length>=MAX_VECTOR_PATHS)throw Error(`This needs more than ${MAX_VECTOR_PATHS} editable color regions. Try fewer colors or a simpler logo.`);
   paths.push({name:`${color} · region ${j+1}`,closed:true,fill:color,stroke:'none',width:0,nodes:o.nodes,
    ...(contours.length>1?{contours:o.holes,fillRule:'evenodd' as const}:{})});
  }
 }
 const graphic=validateVectorGraphic({title:'Flat-color trace',paths});
 return {graphic,palette,holes,quantizedRgba};
}

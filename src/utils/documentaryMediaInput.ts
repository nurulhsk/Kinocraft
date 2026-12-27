/** Browser-owned originals remain local. Only bounded metadata and on-device OCR
 * regions are serialized to the Python planner, never blob URLs or frame bytes. */
export type DocumentaryRegion={x:number;y:number;width:number;height:number};
export type DocumentaryWord={text:string;confidence:number;region:DocumentaryRegion;lineId:string};
export type DocumentaryDescriptor={assetId:string;kind:'image'|'video';originalName:string;description:string;width:number;height:number;duration:number;cuts?:number[];dominantColor?:[number,number,number];ocrFrames:{time:number;words:DocumentaryWord[]}[]};
export type DocumentaryLocalAsset={descriptor:DocumentaryDescriptor;url:string};
export type DocumentaryBinding={assetId:string;kind:'image'|'video';sourceStart:number;sourceEnd:number;width:number;height:number;crop:DocumentaryRegion};
type NativeTextResult={rawValue:string;boundingBox:DOMRectReadOnly};
type Detector={detect(source:CanvasImageSource):Promise<NativeTextResult[]>};
const waitEvent=(target:EventTarget,event:string,action:()=>void,signal?:AbortSignal)=>new Promise<void>((resolve,reject)=>{
 let timer:ReturnType<typeof setTimeout>;const clear=()=>{clearTimeout(timer);target.removeEventListener(event,done);target.removeEventListener('error',fail);signal?.removeEventListener('abort',abort);};
 const done=()=>{clear();resolve();};const fail=()=>{clear();reject(Error('Unable to decode local media'));};const abort=()=>{clear();reject(signal?.reason??new DOMException('Cancelled','AbortError'));};
 timer=setTimeout(fail,12000);target.addEventListener(event,done,{once:true});target.addEventListener('error',fail,{once:true});signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();else action();
});
async function readOCR(source:CanvasImageSource,w:number,h:number):Promise<DocumentaryWord[]>{
 const ctor=(globalThis as typeof globalThis&{TextDetector?:new()=>Detector}).TextDetector;
 if(!ctor)return [];
 // Whole detected text spans keep their actual bounding boxes. No guessed subdivision.
 // Native TextDetector omits confidence; .8 is only the internal conservative
 // admission floor, never an OCR probability displayed or claimed to the user.
 try{const canvas=document.createElement('canvas');const scale=Math.min(1,1600/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));const ctx=canvas.getContext('2d');if(!ctx)return [];ctx.drawImage(source,0,0,canvas.width,canvas.height);const results=await new ctor().detect(canvas);return results.slice(0,80).flatMap((r,i)=>{const b=r.boundingBox;const x=Math.max(0,b.x/canvas.width),y=Math.max(0,b.y/canvas.height),right=Math.min(1,(b.x+b.width)/canvas.width),bottom=Math.min(1,(b.y+b.height)/canvas.height);const text=r.rawValue?.trim().slice(0,128);if(!text||/[\r\n]/.test(text)||!Number.isFinite(x+y+right+bottom)||right<=x||bottom<=y)return [];return[{text,confidence:.8,region:{x,y,width:right-x,height:bottom-y},lineId:String(i)}];});}catch{return [];}
}
/** Lightweight visual measurements: color and coarse discontinuities, not
 * object recognition. Decode only a tiny frame for bounded CPU/memory. */
function visualStats(source:CanvasImageSource){
 const canvas=document.createElement('canvas');canvas.width=32;canvas.height=18;const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return undefined;
 try{ctx.drawImage(source,0,0,32,18);const data=ctx.getImageData(0,0,32,18).data;const hist=new Array<number>(64).fill(0);let count=0,r=0,g=0,b=0;for(let i=0;i<data.length;i+=4){if(data[i+3]<128)continue;const R=data[i],G=data[i+1],B=data[i+2];hist[(R>>6)*16+(G>>6)*4+(B>>6)]++;r+=R;g+=G;b+=B;count++;}if(!count)return undefined;return{hist:hist.map(v=>v/count),color:[Math.round(r/count),Math.round(g/count),Math.round(b/count)] as [number,number,number]};}catch{return undefined;}
}
export async function inspectDocumentaryAsset(file:File,url:string,signal?:AbortSignal):Promise<DocumentaryLocalAsset>{
 const kind=file.type.startsWith('video/')?'video':file.type.startsWith('image/')?'image':null;if(!kind)throw Error('Choose an image or a supported video.');
 const descriptor:DocumentaryDescriptor={assetId:crypto.randomUUID(),kind,originalName:file.name.slice(0,512),description:'',width:0,height:0,duration:0,ocrFrames:[]};
 if(kind==='image'){
  const img=new Image();await waitEvent(img,'load',()=>{img.src=url;},signal);descriptor.width=img.naturalWidth;descriptor.height=img.naturalHeight;
  if(descriptor.width*descriptor.height>40_000_000)throw Error('Image is too large.');descriptor.dominantColor=visualStats(img)?.color;const words=await readOCR(img,descriptor.width,descriptor.height);if(words.length)descriptor.ocrFrames.push({time:0,words});
 }else{
  const v=document.createElement('video');v.muted=true;v.preload='metadata';
  try{await waitEvent(v,'loadeddata',()=>{v.preload='auto';v.src=url;},signal);descriptor.width=v.videoWidth;descriptor.height=v.videoHeight;descriptor.duration=v.duration;
   if(!Number.isFinite(v.duration)||v.duration<.05||v.duration>86400||!v.videoWidth||!v.videoHeight||v.videoWidth*v.videoHeight>40_000_000)throw Error('Unsupported video dimensions or duration.');
   // Bounded coarse sampling looks for scene discontinuities, not precise
   // cut detection. Python selects the edit range; the original is unchanged.
   const count=Math.min(8,Math.max(2,Math.ceil(v.duration/2)));const cuts:number[]=[];let previous:ReturnType<typeof visualStats>;let last=0;const colors:[number,number,number][]=[];
   for(let n=0;n<count;n++){signal?.throwIfAborted();const time=Math.min(v.duration-.001,v.duration*(n+.5)/count);if(Math.abs(v.currentTime-time)>.001)await waitEvent(v,'seeked',()=>{v.currentTime=time;},signal);const stats=visualStats(v);
    if(stats){colors.push(stats.color);if(previous&&stats.hist.reduce((d,x,i)=>d+Math.abs(x-previous!.hist[i]),0)>.85)cuts.push((last+time)/2);previous=stats;last=time;}
    if('TextDetector' in globalThis&&n%2===0){const words=await readOCR(v,v.videoWidth,v.videoHeight);if(words.length)descriptor.ocrFrames.push({time,words});}
   }
   descriptor.cuts=cuts;if(colors.length)descriptor.dominantColor=colors[Math.floor(colors.length/2)];
  }finally{v.pause();v.removeAttribute('src');v.load();}
 }
 if(!descriptor.width||!descriptor.height)throw Error('Unable to read media dimensions.');return {descriptor,url};
}
export function validDocumentaryBinding(raw:unknown,assets:readonly DocumentaryLocalAsset[],duration:number):raw is DocumentaryBinding{
 if(!raw||typeof raw!=='object')return false;const b=raw as DocumentaryBinding;const a=assets.find(a=>a.descriptor.assetId===b.assetId)?.descriptor;
 if(!a||a.kind!==b.kind||b.width!==a.width||b.height!==a.height||![b.sourceStart,b.sourceEnd].every(Number.isFinite)||b.sourceStart<0||b.sourceEnd<b.sourceStart)return false;
 const c=b.crop;if(!c||![c.x,c.y,c.width,c.height].every(Number.isFinite)||c.x<0||c.y<0||c.width<=0||c.height<=0||c.x+c.width>1.000001||c.y+c.height>1.000001)return false;
 return b.kind==='image'?b.sourceStart===0&&b.sourceEnd===0:b.sourceEnd<=a.duration+.005&&b.sourceEnd-b.sourceStart>=duration-.005;
}

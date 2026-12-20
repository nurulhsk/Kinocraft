import {useEffect,useRef,useState} from 'react';
import {vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import {readStaticTracePng,TRACE_FILE_MAX_BYTES,TRACE_MAX_EDGE,traceVectorInk,type InkTraceOptions} from '../utils/vectorInkTrace';
import {traceFlatVectorColors,type ColorTraceResult} from '../utils/vectorColorTrace';

const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 text-xs';
const paper={backgroundColor:'#a3acc0',backgroundImage:'conic-gradient(#d8deea 25%,#a3acc0 0 50%,#d8deea 0 75%,#a3acc0 0)',backgroundSize:'12px 12px'};
type Mode='silhouette'|'outlines'|'colors';
type Source={bitmap:ImageData;preview:string;name:string};
type Result={graphic:VectorGraphic;holes:number;omitted:number;palette?:ColorTraceResult['palette']};

async function decodeLocalTracePng(file:File,signal:AbortSignal):Promise<Source>{
 if(file.size>TRACE_FILE_MAX_BYTES)throw Error('Choose a static PNG up to 4 MiB.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 const header=readStaticTracePng(bytes);
 signal.throwIfAborted();
 const img=new Image(),url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
 let canvas:HTMLCanvasElement|undefined;
 try{
  await new Promise<void>((resolve,reject)=>{
   let finished=false;
   const cancel=()=>finish(()=>reject(new DOMException('PNG read cancelled.','AbortError')));
   const finish=(work:()=>void)=>{
    if(finished)return;
    finished=true;clearTimeout(timer);img.onload=null;img.onerror=null;
    signal.removeEventListener('abort',cancel);work();
   };
   const timer=window.setTimeout(()=>finish(()=>reject(Error('The browser timed out decoding this PNG.'))),8000);
   signal.addEventListener('abort',cancel,{once:true});
   img.onload=()=>finish(resolve);img.onerror=()=>finish(()=>reject(Error('The browser could not decode this PNG.')));
   img.src=url;
  });
  signal.throwIfAborted();
  if(img.naturalWidth!==header.width||img.naturalHeight!==header.height)throw Error('Decoded PNG size differs from the header.');
  const scale=Math.min(1,TRACE_MAX_EDGE/Math.max(header.width,header.height));
  canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(header.width*scale));canvas.height=Math.max(1,Math.round(header.height*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw Error('Could not allocate the local trace canvas.');
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return {bitmap:ctx.getImageData(0,0,canvas.width,canvas.height),preview:canvas.toDataURL('image/png'),name:file.name};
 }finally{
  img.removeAttribute('src');URL.revokeObjectURL(url);
  if(canvas){canvas.width=0;canvas.height=0;}
 }
}

export function VectorForgePngTracePanel({onOpen,disabled=false}:{onOpen:(graphic:VectorGraphic)=>void;disabled?:boolean}){
 const [open,setOpen]=useState(false),[mode,setMode]=useState<Mode>('silhouette');
 const [source,setSource]=useState<Source>(),[result,setResult]=useState<Result>();
 const [thresholdMode,setThresholdMode]=useState<InkTraceOptions['thresholdMode']>('dark');
 const [alphaThreshold,setAlphaThreshold]=useState(128),[luminanceThreshold,setLuminanceThreshold]=useState(128);
 const [minimumArea,setMinimumArea]=useState(5),[simplification,setSimplification]=useState(0),[maxColors,setMaxColors]=useState(4);
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState(''),[status,setStatus]=useState('');
 const active=useRef<AbortController|undefined>(undefined);
 useEffect(()=>()=>active.current?.abort(),[]);
 const adjust=(change:()=>void)=>{change();setResult(undefined);setProblem('');setStatus('');};

 async function choose(file:File){
  active.current?.abort();
  const controller=new AbortController();active.current=controller;
  setBusy(true);setSource(undefined);setResult(undefined);setProblem('');setStatus('');
  try{
   const next=await decodeLocalTracePng(file,controller.signal);
   if(active.current===controller&&!controller.signal.aborted)setSource(next);
  }catch(error){
   if(active.current===controller&&!controller.signal.aborted)setProblem(error instanceof Error?error.message:'Could not read PNG.');
  }finally{if(active.current===controller){active.current=undefined;setBusy(false);}}
 }
 function build(){
  if(!source||busy||disabled)return;
  setResult(undefined);setProblem('');setStatus('');
  try{
   if(mode==='colors'){
    const next=traceFlatVectorColors(source.bitmap,{maxColors,alphaThreshold,simplification});
    setResult({graphic:next.graphic,holes:next.holes,omitted:0,palette:next.palette});
   } else {
    const next=traceVectorInk(source.bitmap,{thresholdMode,alphaThreshold,luminanceThreshold,minimumArea,simplification,output:mode});
    setResult({graphic:next.graphic,holes:next.holes,omitted:next.skipped});
   }
  }catch(error){setProblem(error instanceof Error?error.message:'Could not create editable contours.');}
 }
 return <section aria-label="Vector Forge PNG trace" className="space-y-2 border-t border-white/15 pt-3">
  <button type="button" className={button} aria-expanded={open} onClick={()=>setOpen(!open)}>Trace PNG</button>
  {open&&<fieldset disabled={disabled} className="min-w-0 space-y-2">
   <p className="text-xs text-white/70">Trace simple logos and ink into editable paths on this device. Static PNG only, up to 2048 × 2048 and 4 MiB. Not photo or texture vectorization.</p>
   <label className="block text-xs">PNG image to trace
    <input type="file" className="mt-1 block max-w-full text-xs" accept=".png,image/png" onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void choose(file);}}/>
   </label>
   {busy&&<p role="status" className="text-xs">Reading PNG locally…</p>}
   {source&&<p className="break-all text-xs text-white/70">{source.name} · trace grid {source.bitmap.width} × {source.bitmap.height}</p>}
   <div className="grid gap-2 sm:grid-cols-2">
    <label className="text-xs">PNG trace mode <select className={field} value={mode} onChange={e=>adjust(()=>setMode(e.target.value as Mode))}>
     <option value="silhouette">Monochrome silhouette</option><option value="outlines">Monochrome outlines</option><option value="colors">Flat colors</option>
    </select></label>
    <label className="text-xs">Minimum alpha <input className={field+' w-16'} type="number" min={1} max={255} value={alphaThreshold||''} onChange={e=>adjust(()=>setAlphaThreshold(Number(e.target.value)))}/></label>
    {mode==='colors'?<label className="text-xs">Maximum colors <select className={field} value={maxColors} onChange={e=>adjust(()=>setMaxColors(Number(e.target.value)))}>
     {[2,3,4,5,6].map(value=><option key={value}>{value}</option>)}
    </select></label>:<>
     <label className="text-xs">Threshold method <select className={field} value={thresholdMode} onChange={e=>adjust(()=>setThresholdMode(e.target.value as InkTraceOptions['thresholdMode']))}>
      <option value="dark">Dark ink</option><option value="light">Light ink</option><option value="alpha">Alpha only</option>
     </select></label>
     {thresholdMode!=='alpha'&&<label className="text-xs">Luminance cutoff <input className={field+' w-16'} type="number" min={0} max={255} value={luminanceThreshold} onChange={e=>adjust(()=>setLuminanceThreshold(Number(e.target.value)))}/></label>}
     <label className="text-xs">Minimum region area <input className={field+' w-16'} type="number" min={1} max={10000} value={minimumArea||''} onChange={e=>adjust(()=>setMinimumArea(Number(e.target.value)))}/></label>
    </>}
    <label className="text-xs">Simplification <input className={field+' w-16'} type="number" min={0} max={12} step={.1} value={simplification} onChange={e=>adjust(()=>setSimplification(Number(e.target.value)))}/></label>
   </div>
   <p className="text-xs text-white/65">{mode==='silhouette'?'Solid monochrome shapes fill holes.':mode==='outlines'?'Unfilled outlines keep both exterior and hole boundaries.':'Flat colors preserve transparent holes as editable compound paths; ambiguous geometry is rejected.'}</p>
   <button type="button" className={button} disabled={!source||busy} onClick={build}>Build trace preview</button>
   {problem&&<p role="alert" className="text-xs text-red-300">{problem}</p>}
   {status&&<p role="status" className="text-xs text-white/80">{status}</p>}
   {source&&<div className="grid grid-cols-2 gap-2 text-xs">
    <figure className="min-w-0"><figcaption className="mb-1">Before · sampled PNG</figcaption>
     <div className="h-32 overflow-hidden rounded" style={paper}><img src={source.preview} alt="Original PNG before trace" className="h-full w-full object-contain"/></div>
    </figure>
     <figure className="min-w-0"><figcaption className="mb-1">After · editable vector</figcaption>
      <div className="h-32 overflow-hidden rounded" style={paper}>
       {result&&<img src={vectorDataUrl(result.graphic)} alt="Vector trace after preview" className="h-full w-full object-contain"/>}
      </div>
     </figure>
   </div>}
   {result&&<div className="space-y-2">
    {result.palette&&<ul aria-label="Trace palette" className="flex flex-wrap gap-1">
     {result.palette.map(swatch=><li key={swatch.hex} className="inline-flex items-center gap-1 rounded border border-white/10 px-1 py-0.5 text-xs">
      <span className="size-3 rounded" style={{backgroundColor:swatch.hex}} aria-hidden="true"/>{swatch.hex}
     </li>)}
    </ul>}
    <p className="text-xs">{result.graphic.paths.length} editable {result.graphic.paths.length===1?'path':'paths'} · {result.holes} {result.holes===1?'hole':'holes'} retained{result.omitted?` · ${result.omitted} omitted`:''}</p>
    <p className="text-xs text-white/65">Opening replaces only the current drawing draft, not a placed layer.</p>
    <button type="button" className={button} onClick={()=>{onOpen(result.graphic);setResult(undefined);setStatus('Editable PNG trace opened.');}}>Open editable PNG trace</button>
   </div>}
  </fieldset>}
 </section>;
}

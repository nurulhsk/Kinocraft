import {useEffect,useRef,useState} from 'react';
import type {VectorGraphic} from '../utils/vectorForge';
import type {VectorExportOptions} from '../utils/vectorForgeSvgExport';
import {rasterizeVectorPng} from '../utils/vectorForgePngExport';

const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
export function VectorForgePngExportButton({graphic,options,disabled=false}:{
 graphic:VectorGraphic;
 options:VectorExportOptions;
 disabled?:boolean;
}){
 const [progress,setProgress]=useState(false);
 const [message,setMessage]=useState('');
 const [problem,setProblem]=useState('');
 const job=useRef<AbortController|undefined>(undefined);
 const links=useRef(new Set<string>());
 useEffect(()=>{
  const urls=links.current;
  return()=>{
   const current=job.current;job.current=undefined;current?.abort();
   for(const url of urls)URL.revokeObjectURL(url);urls.clear();
  };
 },[]);
 async function download(){
  if(disabled||job.current)return;
  const controller=new AbortController();
  job.current=controller;setProgress(true);setMessage('');setProblem('');
  try{
   const file=await rasterizeVectorPng(graphic,options,controller.signal);
   if(controller.signal.aborted||job.current!==controller)return;
   const urls=links.current;
   const url=URL.createObjectURL(file.blob);
   urls.add(url);
   const release=()=>{if(urls.delete(url))URL.revokeObjectURL(url);};
   try{
    const anchor=document.createElement('a');
    anchor.href=url;anchor.download=file.filename;
    document.body.append(anchor);
    try{anchor.click();}finally{anchor.remove();}
    // Leave enough time for the browser to start streaming the download.
    window.setTimeout(release,30_000);
   }catch(error){release();throw error;}
   setMessage(`PNG ready: ${file.width} × ${file.height} px.`);
  }catch(error){
   if(job.current!==controller)return;
   if(controller.signal.aborted)setMessage('PNG export cancelled.');
   else setProblem(error instanceof Error?error.message:'Could not create PNG.');
  }finally{if(job.current===controller){job.current=undefined;setProgress(false);}}
 }
 return <div className="space-y-1" aria-label="PNG raster export">
  <div className="flex flex-wrap gap-2">
   <button type="button" className={button} disabled={disabled||progress} onClick={download}>
    {progress?'Rendering PNG…':'Download PNG'}
   </button>
   {progress&&<button type="button" className={button} onClick={()=>job.current?.abort()}>Cancel PNG export</button>}
  </div>
  <p className="text-xs text-white/65">Uses the framing, size and background above. Limit: 16.8 megapixels.</p>
  {message&&<p role="status" className="text-xs text-white/80">{message}</p>}
  {problem&&<p role="alert" className="text-xs text-red-300">{problem}</p>}
 </div>;
}

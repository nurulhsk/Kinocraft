import {useEffect,useMemo,useRef,useState} from 'react';
import {vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import {createKinoVectorDocument,downloadKinoVectorDocument,KINOVECTOR_MAX_BYTES,parseKinoVectorDocument,type KinoVectorDocument} from '../utils/vectorForgeDocument';

const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
export function VectorForgeDocumentPanel({graphic,onOpen,disabled=false}:{
 graphic?:VectorGraphic;
 onOpen:(graphic:VectorGraphic)=>void;
 disabled?:boolean;
}){
 const [shown,setShown]=useState(false);
 const [candidate,setCandidate]=useState<KinoVectorDocument>();
 const [problem,setProblem]=useState('');
 const [status,setStatus]=useState('');
 const [reading,setReading]=useState(false);
 const generation=useRef(0);
 const downloads=useRef(new Set<string>());
 useEffect(()=>{
  const urls=downloads.current;
  return()=>{generation.current++;for(const url of urls)URL.revokeObjectURL(url);urls.clear();};
 },[]);
 const ready=useMemo(()=>{
  if(!shown||!graphic)return false;
  try{createKinoVectorDocument(graphic);return true;}catch{return false;}
 },[graphic,shown]);
 async function read(file:File){
  const current=++generation.current;
  setCandidate(undefined);setReading(true);setProblem('');setStatus('');
  try{
   if(file.size>KINOVECTOR_MAX_BYTES)throw Error('Vector Forge documents must be 1 MiB or smaller.');
   const validated=parseKinoVectorDocument(await file.text());
   if(current===generation.current)setCandidate(validated);
  }catch(error){
   if(current===generation.current)setProblem(error instanceof Error?error.message:'Could not read this drawing.');
  }finally{if(current===generation.current)setReading(false);}
 }
 function save(){
  if(disabled||!graphic)return;
  setProblem('');setStatus('');
  try{
   const output=downloadKinoVectorDocument(graphic);
   const url=URL.createObjectURL(new Blob([output.json],{type:'application/json;charset=utf-8'}));
   const urls=downloads.current;
   urls.add(url);
   const anchor=document.createElement('a');
   anchor.href=url;anchor.download=output.filename;
   document.body.append(anchor);anchor.click();anchor.remove();
   window.setTimeout(()=>{urls.delete(url);URL.revokeObjectURL(url);},30_000);
   setStatus('Editable drawing downloaded.');
  }catch(error){setProblem(error instanceof Error?error.message:'Could not download this drawing.');}
 }
 return <section aria-label="Native vector documents" className="space-y-2 border-t border-white/15 pt-3">
  <button type="button" className={button} aria-expanded={shown} onClick={()=>{
   generation.current++;setCandidate(undefined);setReading(false);setProblem('');setStatus('');setShown(!shown);
  }}>Editable drawing file</button>
  {shown&&<fieldset disabled={disabled} className="min-w-0 space-y-2">
   <p className="text-xs text-white/70">Save or open a .kinovector.json file. Paths, points, curves, paint and gradients stay editable. No upload needed.</p>
   <button type="button" className={button} disabled={!ready||reading} onClick={save}>Download editable drawing</button>
   <label className="block text-xs">Open Vector Forge document
    <input className="mt-1 block text-xs" type="file" accept=".json,application/json" aria-label="Open Vector Forge document"
      onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void read(file);}}/>
   </label>
   {reading&&<p role="status" className="text-xs">Checking drawing…</p>}
   {problem&&<p role="alert" className="text-xs text-red-300">{problem}</p>}
   {status&&<p role="status" className="text-xs text-white/80">{status}</p>}
   {candidate&&<div className="space-y-2 rounded border border-white/15 p-2">
    <img alt="Imported native drawing preview" src={vectorDataUrl(candidate.graphic)} className="max-h-24 max-w-full object-contain" />
    <p className="text-xs">{candidate.graphic.title} · {candidate.graphic.paths.length} editable paths{candidate.graphic.texts?.length?' · '+candidate.graphic.texts.length+' point text objects':''}</p>
    {graphic&&<p className="text-xs text-white/65">Opening replaces the drawing currently in this editor. It does not update an already placed layer.</p>}
    <div className="flex flex-wrap gap-2">
     <button type="button" className={button} onClick={()=>{
      try{onOpen(candidate.graphic);setCandidate(undefined);setProblem('');setStatus('Opened an editable copy.');}
      catch(error){setProblem(error instanceof Error?error.message:'Could not open the drawing.');}
     }}>Open editable copy</button>
     <button type="button" className={button} onClick={()=>setCandidate(undefined)}>Cancel file import</button>
    </div>
   </div>}
  </fieldset>}
 </section>;
}

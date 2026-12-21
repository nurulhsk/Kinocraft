import {useEffect,useRef,useState} from 'react';
import {
 createVectorLibraryBackup,mergeVectorLibraryBackup,previewVectorLibraryRestore,VECTOR_GRAPHIC_LIBRARY_KEY,
 VECTOR_LIBRARY_BACKUP_MAX_BYTES,VECTOR_LIBRARY_BACKUP_NAME,
} from '../utils/vectorGraphicLibrary';

const button='rounded border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
type Candidate={text:string;details:ReturnType<typeof previewVectorLibraryRestore>;revision:string|null};

export function VectorGraphicLibraryBackupPanel({count,onRestored,disabled}:{
 count:number;onRestored:()=>void;disabled:boolean;
}){
 const [candidate,setCandidate]=useState<Candidate>();
 const [reading,setReading]=useState(false);
 const [status,setStatus]=useState('');
 const [error,setError]=useState('');
 const generation=useRef(0);
 const urls=useRef(new Set<string>());
 useEffect(()=>{
  const live=urls.current;
  return()=>{generation.current++;for(const url of live)URL.revokeObjectURL(url);live.clear();};
 },[]);
 const message=(problem:unknown)=>problem instanceof Error?problem.message:'The saved drawing backup could not be processed.';
 function download(){
  setError('');setStatus('');
  try{
   const json=createVectorLibraryBackup(window.localStorage);
   const url=URL.createObjectURL(new Blob([json],{type:'application/json;charset=utf-8'})),live=urls.current;
   live.add(url);
   const anchor=document.createElement('a');anchor.href=url;anchor.download=VECTOR_LIBRARY_BACKUP_NAME;
   try{document.body.append(anchor);anchor.click();}
   finally{anchor.remove();window.setTimeout(()=>{live.delete(url);URL.revokeObjectURL(url);},30_000);}
   setStatus('Saved drawings backup downloaded.');
  }catch(problem){setError(message(problem));}
 }
 async function read(file:File){
  const current=++generation.current;
  setReading(true);setCandidate(undefined);setError('');setStatus('');
  try{
   if(file.size>VECTOR_LIBRARY_BACKUP_MAX_BYTES)throw Error('Saved drawing library backups must be 1 MiB or smaller.');
   const text=await file.text();
   if(generation.current!==current)return;
   const revision=localStorage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY),details=previewVectorLibraryRestore(window.localStorage,text);
   setCandidate({text,details,revision});
  }catch(problem){if(generation.current===current)setError(message(problem));}
  finally{if(generation.current===current)setReading(false);}
 }
 function restore(){
  if(!candidate||disabled)return;
  setError('');setStatus('');
  try{
   const revision=localStorage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY);
   if(revision!==candidate.revision){
    setCandidate({...candidate,revision,details:previewVectorLibraryRestore(window.localStorage,candidate.text)});
    setStatus('The saved library changed. Review the updated preview before restoring.');
    return;
   }
   const {added,duplicates}=mergeVectorLibraryBackup(window.localStorage,candidate.text);
   setCandidate(undefined);onRestored();
   setStatus('Restored '+added+' drawing'+(added===1?'':'s')+'. Skipped '+duplicates+' exact duplicate'+(duplicates===1?'':'s')+'.');
  }catch(problem){setError(message(problem));}
 }
 return <details className="rounded border border-white/15 p-2 text-xs">
  <summary className="cursor-pointer font-medium">Library backup</summary>
  <fieldset disabled={disabled} className="mt-2 min-w-0 space-y-2">
   <p className="text-white/65">Take all saved drawings and their categories to another browser. Restoring only adds copies; it never replaces your library or open drawing.</p>
   <button className={button} type="button" disabled={!count} onClick={download}>Download library backup</button>
   <label className="block">Open library backup
    <input type="file" aria-label="Open library backup" className="mt-1 block" accept=".json,application/json" onChange={event=>{
     const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void read(file);
    }}/>
   </label>
   {reading&&<p role="status">Reading library backup…</p>}
   {error&&<p role="alert" className="text-red-300">{error}</p>}
   {status&&<p role="status">{status}</p>}
   {candidate&&<div aria-label="Library restore preview" className="space-y-2 rounded border border-white/15 p-2">
    <p>New drawings: {candidate.details.titles.length}. Exact duplicates to skip: {candidate.details.duplicates}. Free spaces: {candidate.details.available}.</p>
    {candidate.details.titles.length>candidate.details.available&&<p className="text-red-300">Not enough free spaces. Nothing has been added.</p>}
    {!!candidate.details.titles.length&&<ul className="max-h-24 overflow-auto">
     {candidate.details.titles.map((title,index)=><li key={index} className="break-words">{title}</li>)}
    </ul>}
    <button className={button} type="button" disabled={!candidate.details.titles.length||candidate.details.titles.length>candidate.details.available}
     onClick={restore}>Restore drawings</button>{' '}
    <button className={button} type="button" onClick={()=>{setCandidate(undefined);setStatus('');}}>Cancel restore</button>
   </div>}
  </fieldset>
 </details>;
}

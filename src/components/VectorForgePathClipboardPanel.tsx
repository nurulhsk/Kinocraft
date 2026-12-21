import {useEffect,useRef,useState} from 'react';
import type {VectorGraphic} from '../utils/vectorForge';
import {
 appendVectorPathClipboard,parseVectorPathClipboard,serializeVectorPathClipboard,
 VECTOR_PATH_CLIPBOARD_MAX_BYTES,VECTOR_PATH_CLIPBOARD_MAX_PATHS,type VectorPathClipboardFragment,
} from '../utils/vectorForgePathClipboard';

const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
const textArea='w-full rounded-md border border-white/20 bg-[#12151c] p-2 font-mono text-xs';
type Props={graphic?:VectorGraphic;selectedIndex?:number;onAppend:(graphic:VectorGraphic,firstNewIndex:number)=>void;disabled?:boolean};
export function VectorForgePathClipboardPanel({graphic,selectedIndex,onAppend,disabled=false}:Props){
 const [shown,setShown]=useState(false);
 const [selected,setSelected]=useState<number[]>([]);
 const [payload,setPayload]=useState('');
 const [paste,setPaste]=useState('');
 const [preview,setPreview]=useState<VectorPathClipboardFragment>();
 const [message,setMessage]=useState('');
 const [problem,setProblem]=useState('');
 const [working,setWorking]=useState(false);
 const copyTextArea=useRef<HTMLTextAreaElement>(null);
 const pasteTextArea=useRef<HTMLTextAreaElement>(null);
 const job=useRef(0);
 useEffect(()=>{
  const active=selectedIndex!==undefined&&selectedIndex>=0&&selectedIndex<(graphic?.paths.length??0);
  setSelected(active?[selectedIndex!]:[]);
  setPayload('');
 },[graphic?.paths,selectedIndex]);
 useEffect(()=>()=>{job.current++;},[]);

 function select(next:number[]|((previous:number[])=>number[])){
  setPayload('');setProblem('');setMessage('');
  setSelected(next);
 }
 function toggle(index:number){
  select(prev=>prev.includes(index)?prev.filter(item=>item!==index):prev.length<VECTOR_PATH_CLIPBOARD_MAX_PATHS?[...prev,index]:prev);
 }
 async function copy(){
  if(disabled||working||!graphic)return;
  setProblem('');setMessage('');
  const run=++job.current;
  try{
   const text=serializeVectorPathClipboard(graphic,selected);
   setPayload(text);setWorking(true);
   try{
    if(!navigator.clipboard?.writeText)throw Error('Clipboard writes unavailable.');
    await navigator.clipboard.writeText(text);
    if(job.current===run)setMessage('Editable paths copied. Paste the text in Vector Forge’s path clipboard panel.');
   }catch{
    if(job.current===run)setMessage('Automatic copy was blocked. Select the path text below and use your browser’s Copy command.');
   }
  }catch(error){
   if(job.current===run)setProblem(error instanceof Error?error.message:'Could not copy these paths.');
  }finally{if(job.current===run)setWorking(false);}
 }
 function inspect(){
  setPreview(undefined);setProblem('');setMessage('');
  try{setPreview(parseVectorPathClipboard(paste));}
  catch(error){setProblem(error instanceof Error?error.message:'Could not read copied path text.');}
 }
 function append(restoreFocus:boolean){
  setProblem('');setMessage('');
  try{
   const result=appendVectorPathClipboard(graphic,paste);
   onAppend(result.graphic,result.firstNewIndex);
   setPreview(undefined);setPaste('');setMessage(`Added ${result.added} editable ${result.added===1?'path':'paths'} above existing artwork.`);
   if(restoreFocus)pasteTextArea.current?.focus();
  }catch(error){setProblem(error instanceof Error?error.message:'Could not add these paths.');}
 }
 return <section aria-label="Vector Forge path clipboard" className="space-y-2 border-t border-white/15 pt-3">
  <button type="button" className={button} aria-expanded={shown} onClick={()=>{
   job.current++;setWorking(false);setShown(!shown);setProblem('');setMessage('');setPreview(undefined);
  }}>Copy or paste paths</button>
  {shown&&<fieldset className="min-w-0 space-y-2" disabled={disabled}>
   <p className="text-xs text-white/65">Copy editable paths between drawings. Your points, handles, paints and gradients are kept. No clipboard contents are read automatically.</p>
   {!!graphic?.paths.length&&<>
    <div className="flex flex-wrap items-center gap-2">
     <button type="button" className={button} disabled={working||graphic.paths.length>VECTOR_PATH_CLIPBOARD_MAX_PATHS||selected.length===graphic.paths.length}
      onClick={()=>select(graphic.paths.map((_,index)=>index))}>Select all paths</button>
     <button type="button" className={button} disabled={working||!selected.length} onClick={()=>select([])}>Clear selected paths</button>
     <span className="text-xs text-white/70" aria-live="polite">{selected.length} of {graphic.paths.length} paths selected</span>
    </div>
    {graphic.paths.length>VECTOR_PATH_CLIPBOARD_MAX_PATHS&&<p className="text-xs text-white/65">Choose up to {VECTOR_PATH_CLIPBOARD_MAX_PATHS} paths at a time in larger drawings.</p>}
    <div className="max-h-32 space-y-1 overflow-auto" aria-label="Paths to copy">
     {graphic.paths.map((path,i)=><label className="flex items-center gap-2 text-xs" key={i}>
      <input type="checkbox" checked={selected.includes(i)} disabled={working||(!selected.includes(i)&&selected.length>=VECTOR_PATH_CLIPBOARD_MAX_PATHS)}
       onChange={()=>toggle(i)} aria-label={`Copy path ${i+1}: ${path.name}`}/>
      <span>{i+1}. {path.name}</span></label>)}
    </div>
    <button type="button" className={button} disabled={working||!selected.length} onClick={copy}>{working?'Copying…':'Copy selected paths'}</button>
   </>}
   {payload&&<div className="space-y-1">
    <label className="block text-xs">Editable path text<textarea ref={copyTextArea} className={textArea} rows={2} readOnly value={payload}/></label>
    <button type="button" className={button} onClick={()=>{copyTextArea.current?.focus();copyTextArea.current?.select();}}>Select path text</button>
   </div>}
   <label className="block text-xs">Paste editable path text<textarea ref={pasteTextArea} className={textArea} rows={3} value={paste}
    maxLength={VECTOR_PATH_CLIPBOARD_MAX_BYTES+1} onChange={event=>{setPaste(event.target.value);setPreview(undefined);setProblem('');}}/></label>
   <button type="button" className={button} disabled={!paste.trim()} onClick={inspect}>Review pasted paths</button>
   {preview&&<div className="space-y-1 rounded border border-white/15 p-2">
    {preview.clips?.length? <p className="text-xs">Clipped paths and their editable masks stay linked.</p>:null}
    <p className="text-xs">Will add {preview.paths.length} {preview.paths.length===1?'path':'paths'} without replacing existing artwork.</p>
    <ul className="max-h-24 overflow-auto text-xs">{preview.paths.map((path,i)=><li key={i}>{path.name}</li>)}</ul>
    <button type="button" className={button} onClick={event=>append(event.detail===0)}>Add pasted paths</button>
   </div>}
   {message&&<p role="status" className="text-xs text-white/80">{message}</p>}
   {problem&&<p role="alert" className="text-xs text-red-300">{problem}</p>}
  </fieldset>}
 </section>;
}

import {useId,useState,type KeyboardEvent} from 'react';
import {filterOutlinePaths} from '../utils/vectorPathOutline';
import type {VectorPath} from '../utils/vectorForge';

type Props={paths:VectorPath[];selected:number;onSelect:(index:number)=>void;onFlag:(id:string,flag:'hidden'|'locked',value:boolean)=>void};
const button='rounded border border-white/20 px-2 py-1 hover:bg-white/10 disabled:opacity-40';
export function VectorPathOutlinePanel({paths,selected,onSelect,onFlag}:Props){
 const unique=useId();
 const [query,setQuery]=useState('');
 const [status,setStatus]=useState<'all'|'visible'|'hidden'|'locked'|'unlocked'>('all');
 const rows=filterOutlinePaths(paths,query,status);
 const active=paths[selected];
 const navigate=(event:KeyboardEvent<HTMLDivElement>)=>{
  if(!rows.length||event.altKey||event.ctrlKey||event.metaKey||event.nativeEvent.isComposing)return;
  const here=rows.findIndex(row=>row.index===selected);
  const next=event.key==='ArrowDown'?Math.min(rows.length-1,here+1):event.key==='ArrowUp'?Math.max(0,here-1):
   event.key==='Home'?0:event.key==='End'?rows.length-1:-1;
  if(next<0)return;
  event.preventDefault();event.stopPropagation();
  onSelect(rows[next].index);
 };
 const activeVisible=rows.some(row=>row.index===selected);
 const id=(p:VectorPath,index:number)=>`${unique}-${p.pathId??index}`;
 return <details className="rounded border border-white/15 p-2 text-sm">
  <summary className="cursor-pointer">Path outline</summary>
  <label className="mt-2 block">Find path<input className="mt-1 w-full rounded border border-white/20 bg-[#12151c] px-2 py-1"
   type="search" maxLength={100} value={query} onChange={e=>setQuery(e.target.value)}/></label>
  <label className="my-2 block">Path filter <select className="bg-[#1a1e27]" value={status} onChange={e=>setStatus(e.target.value as typeof status)}>
   <option value="all">All paths</option><option value="visible">Visible</option><option value="hidden">Hidden</option>
   <option value="locked">Locked</option><option value="unlocked">Unlocked</option>
  </select></label>
  <div tabIndex={0} role="listbox" aria-label="Outline paths" className="max-h-36 overflow-auto"
   aria-activedescendant={activeVisible&&active?id(active,selected):undefined} onKeyDown={navigate}>
   {rows.map(({path,index})=><div key={path.pathId??index} id={id(path,index)} role="option" aria-selected={index===selected}
    className={`cursor-pointer px-2 py-1 ${index===selected?'bg-white/15':''}`} onClick={event=>{event.currentTarget.parentElement?.focus();onSelect(index);}}>
    {index+1}. {path.name}{path.hidden?' · Hidden':''}{path.locked?' · Locked':''}
   </div>)}
  </div>
  {!rows.length&&<p role="status" className="text-xs text-white/65">No matching paths.</p>}
  {active?.pathId&&<div className="mt-2 flex flex-wrap gap-2">
   <button className={button} type="button" onClick={()=>onFlag(active.pathId!,'hidden',!active.hidden)}>{active.hidden?'Show selected path':'Hide selected path'}</button>
   <button className={button} type="button" onClick={()=>onFlag(active.pathId!,'locked',!active.locked)}>{active.locked?'Unlock selected path':'Lock selected path'}</button>
  </div>}
 </details>;
}

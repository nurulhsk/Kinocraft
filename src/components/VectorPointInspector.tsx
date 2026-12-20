import {useEffect,useId,useState} from 'react';
import type {FormEvent,KeyboardEvent} from 'react';
import {applyVectorPointDraft,vectorPointDraft,type VectorPointDraft} from '../utils/vectorPointInspector';
import {vectorContours,type VectorPath} from '../utils/vectorForge';

type Props={path:VectorPath;index:number;contour?:number;locked?:boolean;disabled?:boolean;onCommit:(before:VectorPath,after:VectorPath)=>void};
const empty:VectorPointDraft={x:'',y:'',inX:'',inY:'',outX:'',outY:''};
const fieldClass='w-full rounded border border-white/15 bg-transparent px-2 py-1 read-only:opacity-65';
export function VectorPointInspector({path,index,contour=0,locked=false,disabled=false,onCommit}:Props){
  const nodes=vectorContours(path)[contour]??[];
  const node=nodes[index],description=useId();
  const [draft,setDraft]=useState(()=>node?vectorPointDraft(node):empty);
  const [error,setError]=useState('');
  const original=node?vectorPointDraft(node):empty;
  const changed=(Object.keys(original) as (keyof VectorPointDraft)[]).some(k=>original[k]!==draft[k]);
  useEffect(()=>{setDraft(node?vectorPointDraft(node):empty);setError('');},[node,index,contour]);
  if(!node)return null;
  function reset(){setDraft(original);setError('');}
  function submit(e:FormEvent){
    e.preventDefault();
    if(disabled||locked||!changed)return;
    const result=applyVectorPointDraft(path,index,draft,locked,contour);
    if(!result.ok){setError(result.error);return;}
    setError('');
    if(result.changed)onCommit(path,result.path);
    else reset();
  }
  function keyboard(e:KeyboardEvent){
    if(e.key==='Escape'&&(changed||error)){e.preventDefault();e.stopPropagation();reset();}
  }
  const field=(key:keyof VectorPointDraft,label:string,readonly=false)=>
    <label className="block">{label}<input className={fieldClass} inputMode="decimal" value={draft[key]} maxLength={80}
      readOnly={locked||readonly} disabled={disabled} aria-describedby={description}
      onChange={e=>{setError('');setDraft({...draft,[key]:e.currentTarget.value});}}/></label>;
  const noIn=!path.closed&&index===0,noOut=!path.closed&&index===nodes.length-1;
  return <form className="space-y-2 border border-white/15 rounded-md p-2 text-sm"
    aria-label="Anchor coordinates" onSubmit={submit} onKeyDown={keyboard}>
    <h3 className="font-medium">Anchor {index+1} of {nodes.length}</h3>
    <p id={description} className="text-xs text-white/60">
      {locked?'Locked path. Coordinates are read-only. ':'Enter applies all fields as one edit. Escape reverts uncommitted input. '}
      Handle offsets are relative to the anchor. Clear both offsets to remove a handle.
    </p>
    <div className="grid grid-cols-2 gap-2">{field('x','Anchor X')}{field('y','Anchor Y')}</div>
    <div className="grid grid-cols-2 gap-2">{field('inX','Incoming ΔX',noIn)}{field('inY','Incoming ΔY',noIn)}</div>
    <div className="grid grid-cols-2 gap-2">{field('outX','Outgoing ΔX',noOut)}{field('outY','Outgoing ΔY',noOut)}</div>
    {error&&<p role="alert">{error}</p>}
    {!locked&&<div className="flex gap-2">
      <button type="submit" disabled={disabled||!changed} className="rounded border border-white/20 px-2 py-1 disabled:opacity-50">Apply coordinates</button>
      <button type="button" disabled={disabled||!changed} className="rounded border border-white/20 px-2 py-1 disabled:opacity-50" onClick={reset}>Revert fields</button>
    </div>}
  </form>;
}

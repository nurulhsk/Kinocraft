import { useEffect, useState } from 'react';
import {createVectorPointText,validateVectorPointText,type VectorPointText} from '../utils/vectorPointTextModel';

const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 text-xs';
const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';

export function VectorTextToolPanel({texts,selected,onSelect,onChange,disabled=false}:{
 texts:readonly VectorPointText[]; selected?:string; onSelect:(id:string|undefined)=>void;
 onChange:(texts:VectorPointText[])=>void; disabled?:boolean;
}){
 const current=texts.find(t=>t.id===selected);
 const [draft,setDraft]=useState<VectorPointText>(()=>current??createVectorPointText({text:''}));
 const [error,setError]=useState('');
 useEffect(()=>{setDraft(current??createVectorPointText({text:''}));setError('');},[current]);
 const fieldValue=<K extends keyof VectorPointText>(key:K,value:VectorPointText[K])=>setDraft(d=>({...d,[key]:value}));
 const save=()=>{
  try{
   const t=validateVectorPointText(draft);
   onChange(current?texts.map(other=>other.id===t.id?t:other):[...texts,t]);
   onSelect(t.id);setError('');
  }catch(e){setError(e instanceof Error?e.message:String(e));}
 };
 return <details className="text-sm border border-white/15 rounded-md p-2">
  <summary className="cursor-pointer">Type tool: point text</summary>
  <div className="mt-2 flex items-center gap-2">
   <button type="button" className={button} disabled={disabled||texts.length>=64} onClick={()=>{onSelect(undefined);setDraft(createVectorPointText({text:''}));setError('');}}>New point text</button>
   {current&&<button type="button" className={button} disabled={disabled} onClick={()=>{onChange(texts.filter(t=>t.id!==current.id));onSelect(undefined);}}>Remove text</button>}
  </div>
  <ul className="mt-2 space-y-1">{texts.map(t=><li key={t.id}>
   <button type="button" className={button+' w-full truncate text-left'} aria-pressed={selected===t.id} disabled={disabled} onClick={()=>onSelect(t.id)}>{t.text}</button>
  </li>)}</ul>
  <fieldset disabled={disabled} className="mt-2">
   <label className="block text-xs">Text<textarea className={field+' w-full'} rows={3} value={draft.text} onChange={e=>fieldValue('text',e.target.value)} placeholder="কৃষক / किसान / Farmer"/></label>
   <div className="flex flex-wrap items-center gap-2 mt-2">
    {([['x','X',0,1000,1],['y','Y',0,1000,1],['fontSize','Size',6,400,1],['letterSpacing','Tracking',-10,40,.1],['lineHeight','Line height',.8,2.5,.05]] as const).map(([key,label,min,max,step])=><label key={key} className="text-xs">{label} <input className={field+' w-20'} type="number" min={min} max={max} step={step} value={Number.isNaN(draft[key])?'':draft[key]} onChange={e=>fieldValue(key,e.target.valueAsNumber)}/></label>)}
    <label className="text-xs">Weight <select className={field} value={draft.fontWeight} onChange={e=>fieldValue('fontWeight',Number(e.target.value) as VectorPointText['fontWeight'])}>{[400,500,600,700,800,900].map(w=><option key={w} value={w}>{w}</option>)}</select></label>
    <label className="text-xs">Align <select className={field} value={draft.align} onChange={e=>fieldValue('align',e.target.value as VectorPointText['align'])}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
    <label className="text-xs">Colour <input type="color" value={draft.fill} onChange={e=>fieldValue('fill',e.target.value)}/></label>
    <button type="button" className={button} disabled={!draft.text.trim()||(!current&&texts.length>=64)} onClick={save}>{current?'Apply text changes':'Add point text'}</button>
   </div>
  </fieldset>
  {error&&<p role="alert" className="text-xs text-red-300 mt-1">{error}</p>}
  <p className="text-xs text-white/65 mt-2">Point text stays editable in the artwork, recovery, and full drawing SVG. Fonts depend on the installed system fonts.</p>
 </details>;
}

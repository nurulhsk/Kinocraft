import { useState } from 'react';
import { vectorDataUrl,type VectorGraphic } from '../utils/vectorForge';
import {
 captureVectorAppearance,DEFAULT_VECTOR_APPEARANCE_PARTS,previewVectorAppearance,
 type VectorAppearanceParts,type VectorAppearanceStyle,
} from '../utils/vectorAppearanceCopy';

const options=[
 ['paint','Fills, gradients and strokes'],
 ['compositing','Path opacity and blend'],
 ['lighting','Drop shadow, glow and other lighting'],
] as const;
const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
type Draft={base:VectorGraphic;target:number;proposed:VectorGraphic;changed:Array<keyof VectorAppearanceParts>;url:string};

export function VectorAppearanceCopyPanel({graphic,index,disabled,onApply}:{
 graphic:VectorGraphic;index:number;disabled?:boolean;onApply:(value:VectorGraphic)=>void;
}){
 const [copied,setCopied]=useState<VectorAppearanceStyle>();
 const [parts,setParts]=useState<VectorAppearanceParts>({...DEFAULT_VECTOR_APPEARANCE_PARTS});
 const [draft,setDraft]=useState<Draft>();
 const [notice,setNotice]=useState('');
 const [problem,setProblem]=useState('');
 const current=draft&&draft.base===graphic&&draft.target===index?draft:undefined;
 const target=graphic.paths[index];
 function copy(){
  if(!target||disabled)return;
  try {
   setCopied(captureVectorAppearance(target));setDraft(undefined);setProblem('');
   setNotice('Appearance copied. Select a path and choose what to apply.');
  } catch (error) {setProblem(error instanceof Error?error.message:'Could not copy this appearance.');}
 }
 function preview(){
  if(!copied||!target||disabled)return;
  setNotice('');setProblem('');setDraft(undefined);
  try {
   const result=previewVectorAppearance(graphic,index,copied,parts);
   if(!result.changed.length){setNotice('This path already has the selected appearance.');return;}
   setDraft({base:graphic,target:index,proposed:result.graphic,changed:result.changed,url:vectorDataUrl(result.graphic)});
  } catch (error) {setProblem(error instanceof Error?error.message:'Could not preview this appearance.');}
 }
 return <details className="space-y-2 rounded-md border border-white/15 p-2 text-sm">
  <summary className="cursor-pointer">Copy and apply path appearance</summary>
  <button className={button} type="button" disabled={disabled||!target} onClick={copy}>Copy selected path appearance</button>
  {copied&&<fieldset className="space-y-2" disabled={disabled}>
   <legend>Appearance components to apply</legend>
   {options.map(([key,label])=><label className="block" key={key}>
    <input type="checkbox" checked={parts[key]} onChange={event=>{
     setParts({...parts,[key]:event.target.checked});setDraft(undefined);setNotice('');setProblem('');
    }}/>{' '}{label}</label>)}
   <p className="text-xs text-white/65">Replacement affects only selected components. Path anchors, rounding, names and clipping links stay unchanged.</p>
   <button className={button} type="button" disabled={!target||!Object.values(parts).some(Boolean)} onClick={preview}>Preview copied appearance</button>
  </fieldset>}
  {current&&<div className="space-y-2 rounded border border-white/15 p-2">
   <img alt="Proposed path appearance preview" className="h-28 w-full object-contain" src={current.url}/>
   <p className="text-xs text-white/65">Will change: {options.filter(([key])=>current.changed.includes(key)).map(([,label])=>label).join(', ')}.</p>
   <button type="button" className={button} disabled={disabled} onClick={()=>{
    if(disabled||draft?.base!==graphic||draft.target!==index)return;
    onApply(draft.proposed);setDraft(undefined);setNotice('Appearance applied.');
   }}>Apply copied appearance</button>
   <button type="button" className={button} onClick={()=>setDraft(undefined)}>Cancel appearance preview</button>
  </div>}
  {notice&&<p role="status" className="text-xs text-white/80">{notice}</p>}
  {problem&&<p role="alert" className="text-xs text-red-300">{problem}</p>}
 </details>;
}

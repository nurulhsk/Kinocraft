import {VECTOR_BRIEF_BACKGROUNDS,VECTOR_BRIEF_INTENTS,VECTOR_BRIEF_LABELS,type VectorDesignBrief} from '../utils/vectorDesignBrief';

const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 text-xs';
export function VectorForgeBriefControls({value,onChange,disabled=false,referenceColors=[]}:{
 referenceColors?:readonly string[];value:VectorDesignBrief;onChange:(value:VectorDesignBrief)=>void;disabled?:boolean;
}){
 return <fieldset aria-label="Local generation design brief" disabled={disabled} className="rounded border border-white/15 px-2 pb-2 text-xs">
  <legend className="px-1 font-semibold">Design brief</legend>
  <div className="flex flex-wrap gap-2">
   <label>Canvas intent <select aria-label="Canvas intent" className={field} value={value.intent} onChange={event=>onChange({...value,intent:event.target.value as VectorDesignBrief['intent']})}>
    {Object.entries(VECTOR_BRIEF_INTENTS).map(([id,option])=><option key={id} value={id}>{option.label}</option>)}
   </select></label>
   <label>Background <select aria-label="Design brief background" className={field} value={value.background} onChange={event=>onChange({...value,background:event.target.value as VectorDesignBrief['background']})}>
    {Object.entries(VECTOR_BRIEF_BACKGROUNDS).map(([id,option])=><option key={id} value={id}>{option.label}</option>)}
   </select></label>
   <label>Labels <select aria-label="Design brief labels" className={field} value={value.labels} onChange={event=>onChange({...value,labels:event.target.value as VectorDesignBrief['labels']})}>
    {Object.entries(VECTOR_BRIEF_LABELS).map(([id,option])=><option key={id} value={id}>{option.label}</option>)}
   </select></label>
  </div>
  {(referenceColors.length>0||Boolean(value.palette?.length))&&<div className="mt-2 space-y-1">
   <div className="flex flex-wrap items-center gap-2">
    {referenceColors.length>0&&<button type="button" className={field} onClick={()=>onChange({...value,palette:[...referenceColors]})}>Use current artwork colors</button>}
    {Boolean(value.palette?.length)&&<button type="button" className={field} onClick={()=>onChange({...value,palette:undefined})}>Clear reference colors</button>}
   </div>
   {Boolean(value.palette?.length)&&<ul aria-label="Generation reference colors" className="flex flex-wrap items-center gap-1">
    {value.palette?.map(color=><li key={color}><button type="button" className={field} aria-label={'Remove '+color+' from reference colors'}
     onClick={()=>onChange({...value,palette:value.palette?.filter(entry=>entry!==color)})}>
     <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-sm border border-white/30" style={{backgroundColor:color}}/>{color}
    </button></li>)}
   </ul>}
   {Boolean(value.palette?.length)&&<p className="text-white/65">Color reference only. The local model may use other shades; this does not recolor your artwork.</p>}
  </div>}
  <p className="mt-2 text-white/65">Both alternatives use this layout brief. Labels can be added after generation; this only reserves space for them.</p>
 </fieldset>;
}

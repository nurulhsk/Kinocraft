import {VECTOR_BRIEF_BACKGROUNDS,VECTOR_BRIEF_INTENTS,VECTOR_BRIEF_LABELS,type VectorDesignBrief} from '../utils/vectorDesignBrief';

const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 text-xs';
export function VectorForgeBriefControls({value,onChange,disabled=false}:{
 value:VectorDesignBrief;onChange:(value:VectorDesignBrief)=>void;disabled?:boolean;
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
  <p className="mt-2 text-white/65">Both alternatives use this layout brief. Labels can be added after generation; this only reserves space for them.</p>
 </fieldset>;
}

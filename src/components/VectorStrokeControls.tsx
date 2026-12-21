import {useState} from 'react';
import {
  MAX_DASH_VALUES,readStrokeDashInput,VECTOR_STROKE_CAPS,VECTOR_STROKE_JOINS,type VectorStrokeStyle,
} from '../utils/vectorStroke';

export function VectorStrokeControls({style,width,onChange}:{
  style?:VectorStrokeStyle;width:number;onChange:(style:VectorStrokeStyle|undefined)=>void;
}) {
  const current=style??{};
  const unit=Math.max(2,width);
  const [draft,setDraft]=useState<string|null>(null);
  const [error,setError]=useState('');
  const dashText=current.dash?.join(', ')??'';
  const patch=(value:Partial<VectorStrokeStyle>)=>onChange({...current,...value});
  function applyDash() {
    if(draft===null)return;
    try {
      patch({dash:readStrokeDashInput(draft)});
      setDraft(null);
      setError('');
    } catch(error) {
      setError(error instanceof Error?error.message:'Invalid dash pattern.');
    }
  }
  const field=(label:string,value:number,min:number,max:number,change:(value:number)=>void)=>(
    <label className="flex items-center justify-between gap-2">{label}
      <input type="range" aria-label={label} min={min} max={max} value={value} onChange={e=>change(Number(e.target.value))}/>
      <output>{value}</output>
    </label>
  );
  return <fieldset className="space-y-2">
    <legend>Stroke styling</legend>
    <label className="flex justify-between">Stroke cap
      <select value={current.cap??'round'} onChange={e=>patch({cap:e.target.value as VectorStrokeStyle['cap']})}>
        {VECTOR_STROKE_CAPS.map(value=><option key={value}>{value}</option>)}
      </select>
    </label>
    <label className="flex justify-between">Stroke join
      <select value={current.join??'round'} onChange={e=>patch({join:e.target.value as VectorStrokeStyle['join']})}>
        {VECTOR_STROKE_JOINS.map(value=><option key={value}>{value}</option>)}
      </select>
    </label>
    {current.join==='miter'&&field('Stroke miter limit',current.miterLimit??4,1,25,miterLimit=>patch({miterLimit}))}
    {field('Stroke opacity',Math.round((current.opacity??1)*100),0,100,opacity=>patch({opacity:opacity/100}))}
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={()=>{setDraft(null);setError('');patch({dash:undefined,dashOffset:undefined});}}>Solid</button>
      <button type="button" onClick={()=>{setDraft(null);setError('');patch({dash:[3*unit,1.5*unit],dashOffset:0});}}>Dashed</button>
      <button type="button" onClick={()=>{setDraft(null);setError('');patch({cap:'round',dash:[0,1.8*unit],dashOffset:0});}}>Dotted</button>
    </div>
    <label className="flex flex-col">Stroke dash lengths
      <input placeholder="12, 6, 2, 6" title={`Up to ${MAX_DASH_VALUES} lengths. Press Enter to apply.`}
        aria-invalid={Boolean(error)} value={draft??dashText} onChange={e=>{setDraft(e.target.value);setError('');}}
        onBlur={applyDash} onKeyDown={e=>{
          if(e.key==='Enter'){e.preventDefault();applyDash();}
          if(e.key==='Escape'){e.preventDefault();setDraft(null);setError('');}
        }}/>
    </label>
    {error&&<p role="alert">{error}</p>}
    {current.dash&&field('Stroke dash offset',current.dashOffset??0,-1200,1200,dashOffset=>patch({dashOffset}))}
    <button type="button" onClick={()=>{setDraft(null);setError('');onChange(undefined);}}>Reset stroke styling</button>
  </fieldset>;
}

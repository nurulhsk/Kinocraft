import type {VectorFilterRegion} from '../utils/vectorPaintExtent';
import {DEFAULT_VECTOR_SHADOW,MAX_VECTOR_SHADOW_BLUR,MAX_VECTOR_SHADOW_OFFSET,
  vectorShadowDefinition,type VectorShadow} from '../utils/vectorShadow';

export function VectorShadowFilter({shadow,id,region}:{shadow?:VectorShadow;id:string;region?:VectorFilterRegion}){
  if(!shadow||shadow.opacity===0)return null;
  const d=vectorShadowDefinition(shadow,id,region);
  return <filter {...d.filter}>
    <feGaussianBlur {...d.blur}/>
    <feOffset {...d.offset}/>
    <feFlood {...d.flood}/>
    <feComposite {...d.composite}/>
    <feMerge>{d.merge.map(input=><feMergeNode key={input} in={input}/>)}</feMerge>
  </filter>;
}

export function VectorShadowControls({shadow,onChange}:{
  shadow?:VectorShadow;onChange:(shadow:VectorShadow|undefined)=>void;
}){
  const patch=(value:Partial<VectorShadow>)=>{if(shadow)onChange({...shadow,...value});};
  const slider=(label:string,value:number,min:number,max:number,changed:(next:number)=>void)=>(
    <label className="flex items-center justify-between gap-2">{label}
      <input type="range" min={min} max={max} value={value} onChange={e=>changed(Number(e.target.value))}/>
      <output>{value}</output>
    </label>
  );
  return <fieldset className="space-y-2">
    <legend>Drop shadow</legend>
    <label><input type="checkbox" checked={Boolean(shadow)}
      onChange={e=>onChange(e.target.checked?{...DEFAULT_VECTOR_SHADOW}:undefined)}/> Enable drop shadow</label>
    {shadow&&<>
      <label>Shadow color <input type="color" value={shadow.color} onChange={e=>patch({color:e.target.value})}/></label>
      {slider('Shadow horizontal offset',shadow.offsetX,-MAX_VECTOR_SHADOW_OFFSET,MAX_VECTOR_SHADOW_OFFSET,offsetX=>patch({offsetX}))}
      {slider('Shadow vertical offset',shadow.offsetY,-MAX_VECTOR_SHADOW_OFFSET,MAX_VECTOR_SHADOW_OFFSET,offsetY=>patch({offsetY}))}
      {slider('Shadow blur',shadow.blur,0,MAX_VECTOR_SHADOW_BLUR,blur=>patch({blur}))}
      {slider('Shadow opacity',Math.round(shadow.opacity*100),0,100,opacity=>patch({opacity:opacity/100}))}
      <button type="button" onClick={()=>onChange({...DEFAULT_VECTOR_SHADOW})}>Reset shadow settings</button>
    </>}
  </fieldset>;
}

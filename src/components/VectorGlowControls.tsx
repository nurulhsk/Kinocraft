import type {VectorFilterRegion} from '../utils/vectorPaintExtent';
import {DEFAULT_VECTOR_GLOW,MAX_VECTOR_GLOW_RADIUS,vectorGlowDefinition,type VectorGlow,type VectorGlowMode} from '../utils/vectorGlow';

export function VectorGlowFilter({glow,id,region}:{glow?:VectorGlow;id:string;region?:VectorFilterRegion}){
  if(!glow?.radius||!glow.opacity)return null;
  const d=vectorGlowDefinition(glow,id,region);
  return <filter {...d.filter}>
    <feGaussianBlur {...d.blur}/>
    <feComposite {...d.edge}/>
    <feFlood {...d.tint}/>
    <feComposite {...d.paint}/>
    {d.inner?<feComposite {...d.inner}/>:<feMerge>{d.outer!.map(input=><feMergeNode key={input} in={input}/>)}</feMerge>}
  </filter>;
}

export function VectorGlowControls({glow,onChange}:{
  glow?:VectorGlow;onChange:(glow:VectorGlow|undefined)=>void;
}){
  const patch=(value:Partial<VectorGlow>)=>{if(glow)onChange({...glow,...value});};
  function slider(label:string,value:number,max:number,changed:(next:number)=>void){
    return <label className="flex items-center justify-between gap-2">{label}
      <input type="range" min={0} max={max} value={value} onChange={e=>changed(Number(e.target.value))}/>
      <output>{value}</output>
    </label>;
  }
  return <fieldset className="space-y-2">
    <legend>Path glow</legend>
    <label><input type="checkbox" checked={Boolean(glow)}
      onChange={e=>onChange(e.target.checked?{...DEFAULT_VECTOR_GLOW}:undefined)}/> Enable glow</label>
    {glow&&<>
      <label>Glow placement <select value={glow.mode} onChange={e=>patch({mode:e.target.value as VectorGlowMode})}>
        <option value="outer">Outside edge</option><option value="inner">Inside edge</option>
      </select></label>
      <label>Glow color <input type="color" value={glow.color} onChange={e=>patch({color:e.target.value})}/></label>
      {slider('Glow radius',glow.radius,MAX_VECTOR_GLOW_RADIUS,radius=>patch({radius}))}
      {slider('Glow opacity',Math.round(glow.opacity*100),100,opacity=>patch({opacity:opacity/100}))}
    </>}
  </fieldset>;
}

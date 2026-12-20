import {MAX_VECTOR_SHADOW_BLUR,MAX_VECTOR_SHADOW_OFFSET} from '../utils/vectorShadow';
import {DEFAULT_VECTOR_INNER_SHADOW,vectorInnerShadowDefinition,vectorInnerShadowReference,type VectorInnerShadow} from '../utils/vectorInnerShadow';

export function VectorInnerShadowFilter({innerShadow,id}:{innerShadow?:VectorInnerShadow;id:string}){
  if(!innerShadow||!vectorInnerShadowReference(innerShadow,id))return null;
  const d=vectorInnerShadowDefinition(innerShadow,id);
  return <filter {...d.filter}>
    <feGaussianBlur {...d.blur}/><feOffset {...d.offset}/>
    <feComposite {...d.mask}/><feFlood {...d.color}/>
    <feComposite {...d.paint}/><feComposite {...d.finish}/>
  </filter>;
}

export function VectorInnerShadowControls({innerShadow,onChange}:{
  innerShadow?:VectorInnerShadow;onChange:(shadow:VectorInnerShadow|undefined)=>void;
}){
  const patch=(value:Partial<VectorInnerShadow>)=>{if(innerShadow)onChange({...innerShadow,...value});};
  function range(label:string,value:number,min:number,max:number,set:(value:number)=>void){
    return <label className="flex items-center justify-between gap-2">{label}
      <input type="range" min={min} max={max} value={value} onChange={event=>set(Number(event.target.value))}/>
      <output>{value}</output>
    </label>;
  }
  return <fieldset className="space-y-2">
    <legend>Inner shadow</legend>
    <label><input type="checkbox" checked={Boolean(innerShadow)}
      onChange={event=>onChange(event.target.checked?{...DEFAULT_VECTOR_INNER_SHADOW}:undefined)}/> Enable inner shadow</label>
    {innerShadow&&<>
      <label>Inner shadow color <input type="color" value={innerShadow.color} onChange={event=>patch({color:event.target.value})}/></label>
      {range('Inner shadow horizontal offset',innerShadow.offsetX,-MAX_VECTOR_SHADOW_OFFSET,MAX_VECTOR_SHADOW_OFFSET,offsetX=>patch({offsetX}))}
      {range('Inner shadow vertical offset',innerShadow.offsetY,-MAX_VECTOR_SHADOW_OFFSET,MAX_VECTOR_SHADOW_OFFSET,offsetY=>patch({offsetY}))}
      {range('Inner shadow blur',innerShadow.blur,0,MAX_VECTOR_SHADOW_BLUR,blur=>patch({blur}))}
      {range('Inner shadow opacity',Math.round(innerShadow.opacity*100),0,100,opacity=>patch({opacity:opacity/100}))}
      <p className="text-xs">Positive offsets shade the right or bottom edge. Paint transparency and cutouts stay unchanged.</p>
      <button type="button" onClick={()=>onChange({...DEFAULT_VECTOR_INNER_SHADOW})}>Reset inner shadow settings</button>
    </>}
  </fieldset>;
}

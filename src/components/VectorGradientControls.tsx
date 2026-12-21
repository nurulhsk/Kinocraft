import type { ChangeEvent } from 'react';
import {
  addVectorGradientStop, editableVectorGradient, MAX_GRADIENT_STOPS, vectorGradientDefinition,
  MAX_VECTOR_GRADIENT_MIDPOINT,MIN_VECTOR_GRADIENT_MIDPOINT,VECTOR_GRADIENT_EASINGS,type VectorGradientEasing,
  type EditableVectorGradient, type VectorGradient, type VectorGradientStop,
} from '../utils/vectorGradient';

export function VectorGradientPaint({gradient,id}:{gradient:VectorGradient;id:string}) {
  const def=vectorGradientDefinition(gradient);
  const stops=def.stops.map((stop,index)=><stop key={index} {...stop}/>);
  return def.tag==='radialGradient'
    ? <radialGradient id={id} {...def.attributes}>{stops}</radialGradient>
    : <linearGradient id={id} {...def.attributes}>{stops}</linearGradient>;
}

const curveLabels:Record<VectorGradientEasing,string>={linear:'Linear',smooth:'Smooth', 'ease-in':'Ease in', 'ease-out':'Ease out'};
export function VectorGradientControls({gradient,onChange}:{
  gradient:VectorGradient; onChange:(next:EditableVectorGradient)=>void;
}) {
  const current=editableVectorGradient(gradient);
  const field=(label:string,value:number,min:number,max:number,change:(value:number)=>void)=>(
    <label className="flex items-center justify-between gap-2">{label}
      <input type="range" aria-label={label} min={min} max={max} value={value} onChange={e=>change(Number(e.target.value))}/>
      <output>{value}</output>
    </label>
  );
  const updateStop=(index:number,patch:Partial<VectorGradientStop>)=>onChange({...current,
    stops:current.stops.map((s,i)=>i===index?{...s,...patch}:s).sort((a,b)=>a.offset-b.offset)});
  const switchType=(e:ChangeEvent<HTMLSelectElement>)=> {
    if(e.target.value===current.kind)return;
    onChange(e.target.value==='radial'
      ? {kind:'radial',centerX:50,centerY:50,radius:50,stops:current.stops}
      : {kind:'linear',angle:90,stops:current.stops});
  };
  return <fieldset className="space-y-2">
    <legend>Gradient settings</legend>
    <label className="flex justify-between">Gradient type
      <select value={current.kind} onChange={switchType} className="bg-black/25">
        <option value="linear">Linear</option><option value="radial">Radial</option>
      </select>
    </label>
    {current.kind==='linear' ? field('Gradient angle',current.angle,0,360,angle=>onChange({...current,angle})) :
      <>
        {field('Gradient center X',current.centerX,0,100,centerX=>onChange({...current,centerX}))}
        {field('Gradient center Y',current.centerY,0,100,centerY=>onChange({...current,centerY}))}
        {field('Gradient radius',current.radius,1,200,radius=>onChange({...current,radius}))}
      </>}
    <ol className="space-y-2">
      {current.stops.map((stop,index)=><li key={index} className="border-t border-white/10 pt-1">
        <div className="flex items-center justify-between">
          <label>Stop {index+1} color <input type="color" value={stop.color} onChange={e=>updateStop(index,{color:e.target.value})}/></label>
          <button type="button" aria-label={`Remove gradient stop ${index+1}`} disabled={current.stops.length<=2}
            onClick={()=>onChange({...current,stops:current.stops.filter((_,i)=>i!==index)})}>Remove</button>
        </div>
        {field(`Stop ${index+1} position`,Math.round(stop.offset*100),0,100,offset=>updateStop(index,{offset:offset/100}))}
        {field(`Stop ${index+1} opacity`,Math.round((stop.opacity??1)*100),0,100,opacity=>updateStop(index,{opacity:opacity/100}))}
        {index+1<current.stops.length&&current.stops[index+1].offset>stop.offset&&<details className="text-xs">
          <summary>Transition after stop {index+1}</summary>
          {field(`Stop ${index+1} midpoint`,Math.round((stop.midpoint??.5)*100),MIN_VECTOR_GRADIENT_MIDPOINT*100,
            MAX_VECTOR_GRADIENT_MIDPOINT*100,midpoint=>updateStop(index,{midpoint:midpoint===50?undefined:midpoint/100}))}
          <label>Stop {index+1} easing <select aria-label={`Stop ${index+1} easing`} value={stop.easing??'linear'} onChange={e=>updateStop(index,{easing:e.target.value==='linear'?undefined:e.target.value as VectorGradientEasing})}>
            {VECTOR_GRADIENT_EASINGS.map(curve=><option key={curve} value={curve}>{curveLabels[curve]}</option>)}
          </select></label>
          <button type="button" disabled={!stop.midpoint&&!stop.easing}
            onClick={()=>updateStop(index,{midpoint:undefined,easing:undefined})}>Reset transition after stop {index+1}</button>
        </details>}
      </li>)}
    </ol>
    <button type="button" onClick={()=>onChange(addVectorGradientStop(current))}
      disabled={current.stops.length>=MAX_GRADIENT_STOPS}>Add gradient stop</button>
  </fieldset>;
}

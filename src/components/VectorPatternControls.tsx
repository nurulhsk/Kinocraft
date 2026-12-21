import {createElement} from 'react';
import {VECTOR_PATTERN_TYPES,vectorPatternDefinition,type VectorPattern,type VectorPatternOrigin,type VectorPatternType} from '../utils/vectorPattern';

export function VectorPatternPaint({pattern,id,origin}:{pattern:VectorPattern;id:string;origin?:VectorPatternOrigin}){
 const d=vectorPatternDefinition(pattern,id,origin);
 return <pattern {...d.attrs}>{d.tiles.map((tile,key)=>createElement(tile.tag,{...tile.props,key}))}</pattern>;
}
export function VectorPatternControls({pattern,onChange}:{pattern:VectorPattern;onChange:(next:VectorPattern)=>void}){
 const edit=(value:Partial<VectorPattern>)=>onChange({...pattern,...value});
 const slider=(label:string,value:number,min:number,max:number,onSelect:(value:number)=>void)=>(
  <label className="flex items-center justify-between gap-2">{label}
   <input type="range" min={min} max={max} value={value} onChange={event=>onSelect(Number(event.target.value))}/>
   <output>{value}</output>
  </label>
 );
 return <fieldset className="space-y-2">
  <legend>Pattern settings</legend>
  <label>Pattern type <select value={pattern.type} onChange={event=>edit({type:event.target.value as VectorPatternType})}>
   {VECTOR_PATTERN_TYPES.map(type=><option key={type} value={type}>{type[0].toUpperCase()+type.slice(1)}</option>)}
  </select></label>
  <label>Pattern foreground <input type="color" value={pattern.foreground} onChange={event=>edit({foreground:event.target.value})}/></label>
  <label><input type="checkbox" checked={pattern.background==='none'} onChange={event=>edit({background:event.target.checked?'none':'#172839'})}/> Transparent pattern background</label>
  {pattern.background!=='none'&&<label>Pattern background <input type="color" value={pattern.background} onChange={event=>edit({background:event.target.value})}/></label>}
  {slider('Pattern tile size',pattern.size,12,240,size=>edit({size}))}
  {slider('Pattern rotation',pattern.angle,0,360,angle=>edit({angle}))}
  {slider('Pattern weight',pattern.weight,5,95,weight=>edit({weight}))}
 </fieldset>;
}

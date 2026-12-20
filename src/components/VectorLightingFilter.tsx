import type {VectorFilterRegion} from '../utils/vectorPaintExtent';
import type {VectorGlow} from '../utils/vectorGlow';
import type {VectorShadow} from '../utils/vectorShadow';
import {vectorLightingDefinition} from '../utils/vectorLighting';

export function VectorLightingFilter({shadow,glow,id,region}:{
  shadow?:VectorShadow;glow?:VectorGlow;id:string;region?:VectorFilterRegion;
}){
  const d=vectorLightingDefinition(shadow,glow,id,region);
  if(!d)return null;
  const {filter,cast,rim,innerSource,merge}=d;
  return <filter {...filter}>
    <feGaussianBlur {...cast.blur}/>
    <feOffset {...cast.offset}/>
    <feFlood {...cast.flood}/>
    <feComposite {...cast.composite}/>
    <feGaussianBlur {...rim.blur}/>
    <feComposite {...rim.edge}/>
    <feFlood {...rim.tint}/>
    <feComposite {...rim.paint}/>
    {innerSource&&<feComposite {...innerSource}/>}
    <feMerge>{merge.map(input=><feMergeNode key={input} in={input}/>)}</feMerge>
  </filter>;
}

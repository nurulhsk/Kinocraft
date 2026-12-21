import {createElement} from 'react';
import type {VectorFilterRegion} from '../utils/vectorPaintExtent';
import type {VectorGlow} from '../utils/vectorGlow';
import type {VectorShadow} from '../utils/vectorShadow';
import type {VectorInnerShadow} from '../utils/vectorInnerShadow';
import {vectorInnerLightingDefinition} from '../utils/vectorInnerLighting';

export function VectorInnerLightingFilter({innerShadow,shadow,glow,id,region}:{
 innerShadow?:VectorInnerShadow;shadow?:VectorShadow;glow?:VectorGlow;id:string;region?:VectorFilterRegion;
}){
 const result=vectorInnerLightingDefinition(innerShadow,shadow,glow,id,region);
 if(!result)return null;
 return <filter {...result.filter}>
  {result.layers.map(({tag,props},key)=>createElement(tag,{...props,key}))}
  <feMerge>{result.merge.map(input=><feMergeNode key={input} in={input}/>)}</feMerge>
 </filter>;
}

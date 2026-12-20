import type {VectorFilterRegion} from './vectorPaintExtent';
import {vectorGlowDefinition,vectorGlowReference,type VectorGlow} from './vectorGlow';
import {vectorShadowDefinition,vectorShadowReference,type VectorShadow} from './vectorShadow';

/** Use this filter only when both effects render. Existing individual filters remain unchanged. */
export function vectorLightingDefinition(shadow:VectorShadow|undefined,glow:VectorGlow|undefined,id:string,region?:VectorFilterRegion){
  if(!shadow||!glow||!vectorShadowReference(shadow,id)||!vectorGlowReference(glow,id))return undefined;
  const cast=vectorShadowDefinition(shadow,id,region);
  const rim=vectorGlowDefinition(glow,id,region);
  // Every branch uses SVG's original SourceAlpha/SourceGraphic. Never filter one effect's output through the other.
  return {filter:cast.filter,cast,rim,
    innerSource:rim.inner?{...rim.inner,result:'glow-inner-source'}:undefined,
    merge:rim.inner?['shadow-painted','glow-inner-source'] as const:['shadow-painted','glow-painted','SourceGraphic'] as const,
  };
}
export function vectorLightingReference(shadow:VectorShadow|undefined,glow:VectorGlow|undefined,id:string):string|undefined{
  return vectorLightingDefinition(shadow,glow,id)?`url(#${id})`:undefined;
}

export function vectorLightingSvg(shadow:VectorShadow|undefined,glow:VectorGlow|undefined,id:string,region?:VectorFilterRegion):string{
  const d=vectorLightingDefinition(shadow,glow,id,region);
  if(!d)return '';
  const {filter,cast,rim,innerSource,merge}=d;
  return `<filter id="${filter.id}" x="${filter.x}" y="${filter.y}" width="${filter.width}" height="${filter.height}" filterUnits="${filter.filterUnits}" color-interpolation-filters="${filter.colorInterpolationFilters}">`+
    `<feGaussianBlur in="${cast.blur.in}" stdDeviation="${cast.blur.stdDeviation}" result="${cast.blur.result}"/>`+
    `<feOffset in="${cast.offset.in}" dx="${cast.offset.dx}" dy="${cast.offset.dy}" result="${cast.offset.result}"/>`+
    `<feFlood flood-color="${cast.flood.floodColor}" flood-opacity="${cast.flood.floodOpacity}" result="${cast.flood.result}"/>`+
    `<feComposite in="${cast.composite.in}" in2="${cast.composite.in2}" operator="${cast.composite.operator}" result="${cast.composite.result}"/>`+
    `<feGaussianBlur in="${rim.blur.in}" stdDeviation="${rim.blur.stdDeviation}" result="${rim.blur.result}"/>`+
    `<feComposite in="${rim.edge.in}" in2="${rim.edge.in2}" operator="${rim.edge.operator}" k2="${rim.edge.k2}" k3="${rim.edge.k3}" result="${rim.edge.result}"/>`+
    `<feFlood flood-color="${rim.tint.floodColor}" flood-opacity="${rim.tint.floodOpacity}" result="${rim.tint.result}"/>`+
    `<feComposite in="${rim.paint.in}" in2="${rim.paint.in2}" operator="${rim.paint.operator}" result="${rim.paint.result}"/>`+
    (innerSource?`<feComposite in="${innerSource.in}" in2="${innerSource.in2}" operator="${innerSource.operator}" result="${innerSource.result}"/>`:'')+
    `<feMerge>${merge.map(input=>`<feMergeNode in="${input}"/>`).join('')}</feMerge></filter>`;
}

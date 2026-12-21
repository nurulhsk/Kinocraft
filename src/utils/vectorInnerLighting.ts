import type {VectorFilterRegion} from './vectorPaintExtent';
import {vectorGlowDefinition,vectorGlowReference,type VectorGlow} from './vectorGlow';
import {vectorShadowDefinition,vectorShadowReference,type VectorShadow} from './vectorShadow';
import {vectorInnerShadowDefinition,vectorInnerShadowReference,type VectorInnerShadow} from './vectorInnerShadow';

type Tag='feGaussianBlur'|'feOffset'|'feComposite'|'feFlood';
type Primitive={tag:Tag;props:Record<string,string|number>};
const primitive=(tag:Tag,props:Primitive['props']):Primitive=>({tag,props});

/** One filter; every effect samples the original, same SourceAlpha, not a prior effect. */
export function vectorInnerLightingDefinition(
 inner:VectorInnerShadow|undefined,shadow:VectorShadow|undefined,glow:VectorGlow|undefined,id:string,region?:VectorFilterRegion,
){
 if(!inner||!vectorInnerShadowReference(inner,id))return undefined;
 const inset=vectorInnerShadowDefinition(inner,id,region);
 const cast=shadow&&vectorShadowReference(shadow,id)?vectorShadowDefinition(shadow,id,region):undefined;
 const rim=glow&&vectorGlowReference(glow,id)?vectorGlowDefinition(glow,id,region):undefined;
 const layers:Primitive[]=[];
 const under:string[]=[];
 if(cast){
  layers.push(primitive('feGaussianBlur',cast.blur),primitive('feOffset',cast.offset),primitive('feFlood',cast.flood),primitive('feComposite',cast.composite));
  under.push('shadow-painted');
 }
 if(rim){
  layers.push(primitive('feGaussianBlur',rim.blur),primitive('feComposite',rim.edge),primitive('feFlood',rim.tint),primitive('feComposite',rim.paint));
  if(!rim.inner)under.push('glow-painted');
 }
 layers.push(primitive('feGaussianBlur',inset.blur),primitive('feOffset',inset.offset),
  primitive('feComposite',inset.mask),primitive('feFlood',inset.color),primitive('feComposite',inset.paint));
 // These final composites only combine independently authored colors. Source
 // alpha is preserved via atop; the result of one effect never drives another mask.
 if(rim?.inner)layers.push(primitive('feComposite',{...rim.inner,result:'glow-inner-source'}));
 layers.push(primitive('feComposite',{...inset.finish,in2:rim?.inner?'glow-inner-source':'SourceGraphic',result:'inner-shadow-source'}));
 return {filter:inset.filter,layers,merge:[...under,'inner-shadow-source']};
}

const svgAttribute:Record<string,string>={'colorInterpolationFilters':'color-interpolation-filters','floodColor':'flood-color','floodOpacity':'flood-opacity'};
function attributes(props:Primitive['props']){
 return Object.entries(props).map(([key,value])=>`${svgAttribute[key]??key}="${value}"`).join(' ');
}

export function vectorInnerLightingSvg(inner:VectorInnerShadow|undefined,shadow:VectorShadow|undefined,glow:VectorGlow|undefined,id:string,region?:VectorFilterRegion){
 const d=vectorInnerLightingDefinition(inner,shadow,glow,id,region);
 if(!d)return '';
 return `<filter ${attributes(d.filter)}>`+d.layers.map(p=>`<${p.tag} ${attributes(p.props)}/>`).join('')+
  `<feMerge>${d.merge.map(input=>`<feMergeNode in="${input}"/>`).join('')}</feMerge></filter>`;
}

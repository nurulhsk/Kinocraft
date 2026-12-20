import type {VectorFilterRegion} from './vectorPaintExtent';
import {validateVectorShadow,type VectorShadow} from './vectorShadow';

export type VectorInnerShadow=VectorShadow;
export const DEFAULT_VECTOR_INNER_SHADOW:VectorInnerShadow={color:'#101827',offsetX:10,offsetY:12,blur:9,opacity:.55};

const ID=/^[a-zA-Z_][\w-]{0,100}$/;
export const vectorInnerShadowActive=(shadow:VectorInnerShadow|undefined):shadow is VectorInnerShadow=>
  Boolean(shadow?.opacity&&(shadow.offsetX||shadow.offsetY||shadow.blur));

export const validateVectorInnerShadow=validateVectorShadow;

export function vectorInnerShadowDefinition(shadow:VectorInnerShadow,id:string,region?:VectorFilterRegion){
  if(!ID.test(id))throw new Error('Invalid inner shadow filter identifier.');
  const s=validateVectorInnerShadow(shadow)!;
  return {
    filter:{id,x:-224,y:-224,width:1448,height:1448,...region,filterUnits:'userSpaceOnUse' as const,colorInterpolationFilters:'sRGB' as const},
    blur:{in:'SourceAlpha',stdDeviation:s.blur,result:'inner-shadow-blur'},
    // Move the silhouette opposite the requested dark edge. Positive controls
    // reveal the right and bottom edges; negative controls reveal left and top.
    offset:{in:'inner-shadow-blur',dx:-s.offsetX||0,dy:-s.offsetY||0,result:'inner-shadow-offset'},
    mask:{in:'SourceAlpha',in2:'inner-shadow-offset',operator:'arithmetic' as const,k2:1,k3:-1,result:'inner-shadow-mask'},
    color:{floodColor:s.color,floodOpacity:s.opacity,result:'inner-shadow-color'},
    paint:{in:'inner-shadow-color',in2:'inner-shadow-mask',operator:'in' as const,result:'inner-shadow-painted'},
    // The color is composited inside the ORIGINAL source's alpha, even when
    // the path or paint is translucent or contains open/compound holes.
    finish:{in:'inner-shadow-painted',in2:'SourceGraphic',operator:'atop' as const},
  };
}

export function vectorInnerShadowReference(shadow:VectorInnerShadow|undefined,id:string):string|undefined{
  if(!vectorInnerShadowActive(shadow))return undefined;
  if(!ID.test(id))throw new Error('Invalid inner shadow filter identifier.');
  return `url(#${id})`;
}

export function vectorInnerShadowSvg(shadow:VectorInnerShadow|undefined,id:string):string {
  if(!vectorInnerShadowActive(shadow))return '';
  const {filter,blur,offset,mask,color,paint,finish}=vectorInnerShadowDefinition(shadow,id);
  return `<filter id="${filter.id}" x="${filter.x}" y="${filter.y}" width="${filter.width}" height="${filter.height}" filterUnits="${filter.filterUnits}" color-interpolation-filters="${filter.colorInterpolationFilters}">`+
    `<feGaussianBlur in="${blur.in}" stdDeviation="${blur.stdDeviation}" result="${blur.result}"/>`+
    `<feOffset in="${offset.in}" dx="${offset.dx}" dy="${offset.dy}" result="${offset.result}"/>`+
    `<feComposite in="${mask.in}" in2="${mask.in2}" operator="${mask.operator}" k2="${mask.k2}" k3="${mask.k3}" result="${mask.result}"/>`+
    `<feFlood flood-color="${color.floodColor}" flood-opacity="${color.floodOpacity}" result="${color.result}"/>`+
    `<feComposite in="${paint.in}" in2="${paint.in2}" operator="${paint.operator}" result="${paint.result}"/>`+
    `<feComposite in="${finish.in}" in2="${finish.in2}" operator="${finish.operator}"/></filter>`;
}

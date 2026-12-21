import type {VectorFilterRegion} from './vectorPaintExtent';
export type VectorShadow={color:string;offsetX:number;offsetY:number;blur:number;opacity:number};
export const DEFAULT_VECTOR_SHADOW:VectorShadow={color:'#101923',offsetX:12,offsetY:18,blur:12,opacity:.42};
export const MAX_VECTOR_SHADOW_OFFSET=96;
export const MAX_VECTOR_SHADOW_BLUR=32;

// The local drawing uses a fixed 1000 × 1000 viewBox. 96 offset + 4×32 blur
// radius fit within this bounded filter region, including artboard edges.
const bounds={x:-224,y:-224,width:1448,height:1448,filterUnits:'userSpaceOnUse' as const};
const validId=/^[a-zA-Z_][\w-]{0,100}$/;
function number(value:unknown,min:number,max:number,label:string):number{
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)
    throw new Error(`Shadow ${label} must be between ${min} and ${max}.`);
  return value;
}
export function validateVectorShadow(value:unknown):VectorShadow|undefined{
  if(value===undefined)return undefined;
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid vector shadow.');
  const s=value as Record<string,unknown>;
  if(Object.keys(s).some(key=>!['color','offsetX','offsetY','blur','opacity'].includes(key)))
    throw new Error('Unknown shadow property.');
  if(typeof s.color!=='string'||!/^#[\da-f]{6}$/i.test(s.color))throw new Error('Shadow color must be #rrggbb.');
  return {color:s.color,offsetX:number(s.offsetX,-MAX_VECTOR_SHADOW_OFFSET,MAX_VECTOR_SHADOW_OFFSET,'horizontal offset'),
    offsetY:number(s.offsetY,-MAX_VECTOR_SHADOW_OFFSET,MAX_VECTOR_SHADOW_OFFSET,'vertical offset'),
    blur:number(s.blur,0,MAX_VECTOR_SHADOW_BLUR,'blur'),opacity:number(s.opacity,0,1,'opacity')};
}

export function vectorShadowDefinition(shadow:VectorShadow,id:string,region?:VectorFilterRegion){
  if(!validId.test(id))throw new Error('Invalid shadow filter identifier.');
  const s=validateVectorShadow(shadow)!;
  return {
    filter:{id,...bounds,...region,colorInterpolationFilters:'sRGB' as const},
    blur:{in:'SourceAlpha',stdDeviation:s.blur,result:'shadow-blur'},
    offset:{in:'shadow-blur',dx:s.offsetX,dy:s.offsetY,result:'shadow-offset'},
    flood:{floodColor:s.color,floodOpacity:s.opacity,result:'shadow-color'},
    composite:{in:'shadow-color',in2:'shadow-offset',operator:'in' as const,result:'shadow-painted'},
    merge:['shadow-painted','SourceGraphic'] as const,
  };
}
export function vectorShadowReference(shadow:VectorShadow|undefined,id:string):string|undefined{
  if(!shadow||shadow.opacity===0)return undefined;
  if(!validId.test(id))throw new Error('Invalid shadow filter identifier.');
  return `url(#${id})`;
}
export function vectorShadowSvg(shadow:VectorShadow|undefined,id:string,region?:VectorFilterRegion):string {
  if(!shadow||shadow.opacity===0)return '';
  const {filter,blur,offset,flood,composite,merge}=vectorShadowDefinition(shadow,id,region);
  return `<filter id="${filter.id}" x="${filter.x}" y="${filter.y}" width="${filter.width}" height="${filter.height}" filterUnits="${filter.filterUnits}" color-interpolation-filters="${filter.colorInterpolationFilters}">`+
    `<feGaussianBlur in="${blur.in}" stdDeviation="${blur.stdDeviation}" result="${blur.result}"/>`+
    `<feOffset in="${offset.in}" dx="${offset.dx}" dy="${offset.dy}" result="${offset.result}"/>`+
    `<feFlood flood-color="${flood.floodColor}" flood-opacity="${flood.floodOpacity}" result="${flood.result}"/>`+
    `<feComposite in="${composite.in}" in2="${composite.in2}" operator="${composite.operator}" result="${composite.result}"/>`+
    `<feMerge>${merge.map(input=>`<feMergeNode in="${input}"/>`).join('')}</feMerge></filter>`;
}

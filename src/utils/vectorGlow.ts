import type {VectorFilterRegion} from './vectorPaintExtent';
export type VectorGlowMode='inner'|'outer';
export type VectorGlow={mode:VectorGlowMode;color:string;radius:number;opacity:number};
export const MAX_VECTOR_GLOW_RADIUS=32;
export const DEFAULT_VECTOR_GLOW:VectorGlow={mode:'outer',color:'#ffe2a1',radius:9,opacity:.55};
const validId=/^[A-Za-z_][\w-]{0,100}$/;
const bounds={x:-128,y:-128,width:1256,height:1256,filterUnits:'userSpaceOnUse' as const};
const active=(glow:VectorGlow|undefined):glow is VectorGlow=>Boolean(glow?.radius&&glow.opacity);

export function validateVectorGlow(input:unknown):VectorGlow|undefined {
  if(input===undefined)return undefined;
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Invalid vector glow.');
  const g=input as Record<string,unknown>;
  if(Object.keys(g).some(key=>!['mode','color','radius','opacity'].includes(key)))throw new Error('Unknown glow property.');
  if(g.mode!=='inner'&&g.mode!=='outer')throw new Error('Unknown glow mode.');
  if(typeof g.color!=='string'||!/^#[\da-f]{6}$/i.test(g.color))throw new Error('Glow color must be #rrggbb.');
  if(typeof g.radius!=='number'||!Number.isFinite(g.radius)||g.radius<0||g.radius>MAX_VECTOR_GLOW_RADIUS)
    throw new Error('Glow radius must be between 0 and 32.');
  if(typeof g.opacity!=='number'||!Number.isFinite(g.opacity)||g.opacity<0||g.opacity>1)
    throw new Error('Glow opacity must be between 0 and 1.');
  return {mode:g.mode,color:g.color,radius:g.radius,opacity:g.opacity};
}

/** True signed edge mask from source alpha, without filling uniformly translucent areas. */
export function vectorGlowDefinition(glow:VectorGlow,id:string,region?:VectorFilterRegion) {
  if(!validId.test(id))throw new Error('Invalid glow filter identifier.');
  const g=validateVectorGlow(glow)!;
  const inner=g.mode==='inner';
  return {
    filter:{id,...bounds,...region,colorInterpolationFilters:'sRGB' as const},
    blur:{in:'SourceAlpha',stdDeviation:g.radius,result:'glow-blur'},
    edge:{in:inner?'SourceAlpha':'glow-blur',in2:inner?'glow-blur':'SourceAlpha',
      operator:'arithmetic' as const,k2:1,k3:-1,result:'glow-edge'},
    tint:{floodColor:g.color,floodOpacity:g.opacity,result:'glow-color'},
    paint:{in:'glow-color',in2:'glow-edge',operator:'in' as const,result:'glow-painted'},
    // Atop keeps the exact original alpha for inner glow, incl. translucent fills and holes.
    inner:inner?{in:'glow-painted',in2:'SourceGraphic',operator:'atop' as const}:undefined,
    outer:inner?undefined:['glow-painted','SourceGraphic'] as const,
  };
}
export function vectorGlowReference(glow:VectorGlow|undefined,id:string):string|undefined{
  if(!active(glow))return undefined;
  if(!validId.test(id))throw new Error('Invalid glow filter identifier.');
  return `url(#${id})`;
}
export function vectorGlowSvg(glow:VectorGlow|undefined,id:string,region?:VectorFilterRegion):string {
  if(!active(glow))return '';
  const {filter,blur,edge,tint,paint,inner,outer}=vectorGlowDefinition(glow,id,region);
  return `<filter id="${filter.id}" x="${filter.x}" y="${filter.y}" width="${filter.width}" height="${filter.height}" filterUnits="${filter.filterUnits}" color-interpolation-filters="${filter.colorInterpolationFilters}">`+
    `<feGaussianBlur in="${blur.in}" stdDeviation="${blur.stdDeviation}" result="${blur.result}"/>`+
    `<feComposite in="${edge.in}" in2="${edge.in2}" operator="${edge.operator}" k2="${edge.k2}" k3="${edge.k3}" result="${edge.result}"/>`+
    `<feFlood flood-color="${tint.floodColor}" flood-opacity="${tint.floodOpacity}" result="${tint.result}"/>`+
    `<feComposite in="${paint.in}" in2="${paint.in2}" operator="${paint.operator}" result="${paint.result}"/>`+
    (inner?`<feComposite in="${inner.in}" in2="${inner.in2}" operator="${inner.operator}"/>`:
    `<feMerge>${outer!.map(input=>`<feMergeNode in="${input}"/>`).join('')}</feMerge>`)+
    '</filter>';
}

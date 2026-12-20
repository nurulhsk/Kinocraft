/** Normalized object-bounding-box gradients. Legacy from/to paths remain valid. */
export type LegacyVectorGradient = { from:string; to:string; angle:number; kind?:undefined };
export type VectorGradientStop = { offset:number; color:string; opacity?:number };
export type EditableVectorGradient =
  | { kind:'linear'; angle:number; stops:VectorGradientStop[] }
  | { kind:'radial'; centerX:number; centerY:number; radius:number; stops:VectorGradientStop[] };
export type VectorGradient = LegacyVectorGradient | EditableVectorGradient;

export const MAX_GRADIENT_STOPS = 12;
const HEX = /^#[\da-f]{6}$/i;
const color = (value: unknown): string => {
  if (typeof value !== 'string' || !HEX.test(value)) throw new Error('Gradient stops need #rrggbb colors.');
  return value;
};
function range(value: unknown, min:number, max:number, label:string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    throw new Error(`Invalid gradient ${label}; expected ${min}–${max}.`);
  return value;
}
function record(value:unknown): Record<string,unknown> {
  if (typeof value !== 'object' || !value || Array.isArray(value)) throw new Error('Invalid gradient.');
  return value as Record<string,unknown>;
}

/** Stable order preserves intentional duplicate-offset hard transitions. */
export function validateVectorGradient(value:unknown):VectorGradient {
  const raw=record(value);
  if (raw.kind === undefined)
    return {from:color(raw.from),to:color(raw.to),angle:range(raw.angle,0,360,'angle')};
  if (raw.kind !== 'linear' && raw.kind !== 'radial') throw new Error('Unknown gradient type.');
  if (!Array.isArray(raw.stops) || raw.stops.length<2 || raw.stops.length>MAX_GRADIENT_STOPS)
    throw new Error(`Gradient requires 2–${MAX_GRADIENT_STOPS} stops.`);
  const stops=raw.stops.map(entry=>{
    const stop=record(entry);
    return {offset:range(stop.offset,0,1,'offset'),color:color(stop.color),
      ...(stop.opacity===undefined?{}:{opacity:range(stop.opacity,0,1,'opacity')})};
  }).sort((a,b)=>a.offset-b.offset);
  return raw.kind==='linear' ? {kind:raw.kind,angle:range(raw.angle,0,360,'angle'),stops}
    : {kind:raw.kind,centerX:range(raw.centerX,0,100,'center X'),centerY:range(raw.centerY,0,100,'center Y'),
      radius:range(raw.radius,1,200,'radius'),stops};
}

export function editableVectorGradient(value:VectorGradient):EditableVectorGradient {
  const checked=validateVectorGradient(value);
  if (checked.kind) return checked;
  return {kind:'linear',angle:checked.angle,stops:[{offset:0,color:checked.from},{offset:1,color:checked.to}]};
}

export function gradientBounds(angle:number) {
  const radians=range(angle,0,360,'angle')*Math.PI/180;
  const dx=Math.cos(radians)*50,dy=Math.sin(radians)*50;
  return {x1:`${50-dx}%`,y1:`${50-dy}%`,x2:`${50+dx}%`,y2:`${50+dy}%`};
}

/** Shared by the SVG stage and the self-contained serialized drawing. */
export function vectorGradientDefinition(value:VectorGradient) {
  const g=editableVectorGradient(value);
  const stops=g.stops.map(s=>({offset:s.offset,stopColor:s.color,stopOpacity:s.opacity??1}));
  if (g.kind==='radial') return {tag:'radialGradient' as const,attributes:{cx:`${g.centerX}%`,cy:`${g.centerY}%`,r:`${g.radius}%`},stops};
  return {tag:'linearGradient' as const,attributes:gradientBounds(g.angle),stops};
}

export function vectorGradientSvg(value:VectorGradient,id:string):string {
  if (!/^[\w-]+$/.test(id)) throw new Error('Invalid gradient identifier.');
  const {tag,attributes,stops}=vectorGradientDefinition(value);
  return `<${tag} id="${id}" ${Object.entries(attributes).map(([key,item])=>`${key}="${item}"`).join(' ')}>`+
    stops.map(s=>`<stop offset="${s.offset}" stop-color="${s.stopColor}"${s.stopOpacity===1?'':` stop-opacity="${s.stopOpacity}"`}/>`).join('')+`</${tag}>`;
}

/** Insert a visually neutral stop in the widest span; changes remain editable. */
export function addVectorGradientStop(value:VectorGradient):EditableVectorGradient {
  const current=editableVectorGradient(value);
  if(current.stops.length>=MAX_GRADIENT_STOPS)return current;
  let left=current.stops[0],right=current.stops[1];
  for(let i=1;i<current.stops.length-1;i++){
    if(current.stops[i+1].offset-current.stops[i].offset>right.offset-left.offset)
      [left,right]=[current.stops[i],current.stops[i+1]];
  }
  const opacity=((left.opacity??1)+(right.opacity??1))/2;
  const hex=[1,3,5].map(i=>{
    const a=parseInt(left.color.slice(i,i+2),16),b=parseInt(right.color.slice(i,i+2),16);
    return Math.round((a+b)/2).toString(16).padStart(2,'0');
  }).join('');
  return {...current,stops:[...current.stops,{offset:(left.offset+right.offset)/2,color:`#${hex}`,opacity}]
    .sort((a,b)=>a.offset-b.offset)};
}

export const VECTOR_STROKE_CAPS = ['round','butt','square'] as const;
export const VECTOR_STROKE_JOINS = ['round','miter','bevel'] as const;
export const MAX_DASH_VALUES = 12;
export type VectorStrokeStyle = {
  cap?:typeof VECTOR_STROKE_CAPS[number];
  join?:typeof VECTOR_STROKE_JOINS[number];
  dash?:number[];
  dashOffset?:number;
  miterLimit?:number;
  opacity?:number;
};
type StrokePath = {stroke:string;width:number;strokeStyle?:VectorStrokeStyle};
const bounded=(value:unknown,min:number,max:number,key:string)=>{
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)
    throw new Error(`Stroke ${key} must be between ${min} and ${max}.`);
  return value;
};
export function validateVectorStroke(value:unknown):VectorStrokeStyle {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid stroke style.');
  const source=value as Record<string,unknown>, result:VectorStrokeStyle={};
  if(source.cap!==undefined){
    if(!VECTOR_STROKE_CAPS.includes(source.cap as NonNullable<VectorStrokeStyle['cap']>))throw new Error('Invalid stroke cap.');
    result.cap=source.cap as NonNullable<VectorStrokeStyle['cap']>;
  }
  if(source.join!==undefined){
    if(!VECTOR_STROKE_JOINS.includes(source.join as NonNullable<VectorStrokeStyle['join']>))throw new Error('Invalid stroke join.');
    result.join=source.join as NonNullable<VectorStrokeStyle['join']>;
  }
  if(source.dash!==undefined){
    if(!Array.isArray(source.dash)||source.dash.length<1||source.dash.length>MAX_DASH_VALUES)
      throw new Error(`Enter 1–${MAX_DASH_VALUES} stroke dash lengths.`);
    const dash=source.dash.map(item=>bounded(item,0,400,'dash length'));
    if(!dash.some(length=>length>0))throw new Error('At least one stroke dash length must be positive.');
    result.dash=dash;
  }
  if(source.dashOffset!==undefined)result.dashOffset=bounded(source.dashOffset,-1200,1200,'dash offset');
  if(source.miterLimit!==undefined)result.miterLimit=bounded(source.miterLimit,1,25,'miter limit');
  if(source.opacity!==undefined)result.opacity=bounded(source.opacity,0,1,'opacity');
  return result;
}

export function readStrokeDashInput(raw:string):number[]|undefined {
  const trimmed=raw.trim();
  if(!trimmed)return undefined;
  if(trimmed.length>150||!/^(?:\d+(?:\.\d+)?|\.\d+)(?:(?:\s*,\s*|\s+)(?:\d+(?:\.\d+)?|\.\d+))*$/.test(trimmed))
    throw new Error('Use comma-separated numbers, for example 12, 6, 2, 6.');
  return validateVectorStroke({dash:trimmed.split(/[\s,]+/).map(Number)}).dash;
}

/** One canonical set of SVG presentation attributes for both React and serialized SVG. */
export function vectorStrokeProps(path:StrokePath) {
  if(!/^(?:#[\da-f]{6}|none)$/i.test(path.stroke))throw new Error('Invalid stroke color.');
  const style=path.strokeStyle===undefined?{}:validateVectorStroke(path.strokeStyle);
  return {stroke:path.stroke,strokeWidth:bounded(path.width,0,80,'width'),
    strokeLinecap:style.cap??'round',strokeLinejoin:style.join??'round',
    strokeDasharray:style.dash?.join(' '),
    strokeDashoffset:style.dash ? style.dashOffset : undefined,
    strokeMiterlimit:style.join==='miter' ? style.miterLimit : undefined,
    strokeOpacity:style.opacity};
}

const attributeNames={
  stroke:'stroke',strokeWidth:'stroke-width',strokeLinecap:'stroke-linecap',strokeLinejoin:'stroke-linejoin',
  strokeDasharray:'stroke-dasharray',strokeDashoffset:'stroke-dashoffset',strokeMiterlimit:'stroke-miterlimit',
  strokeOpacity:'stroke-opacity',
} as const;

export function vectorStrokeAttributes(path:StrokePath):string{
  const props=vectorStrokeProps(path);
  return (Object.keys(attributeNames) as Array<keyof typeof attributeNames>)
    .flatMap(key=>props[key]===undefined?[]:[`${attributeNames[key]}="${props[key]}"`]).join(' ');
}

export function vectorStrokeVisible(path:StrokePath):boolean {
  return path.stroke!=='none' && path.width>0 && (path.strokeStyle?.opacity??1)>0;
}

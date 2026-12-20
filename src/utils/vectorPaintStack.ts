import {validateVectorPattern,vectorPatternSvg,type VectorPattern,type VectorPatternOrigin} from './vectorPattern';
import { editableVectorGradient, validateVectorGradient, vectorGradientSvg, type VectorGradient } from './vectorGradient';
import { validateVectorStroke, vectorStrokeAttributes, vectorStrokeProps, vectorStrokeVisible, type VectorStrokeStyle } from './vectorStroke';

export const MAX_VECTOR_PAINTS = 6;
type Layer = {index:number; props:import('react').SVGProps<SVGPathElement>; paint:VectorPaintEntry; gradientId?:string; patternId?:string};

type Common = { enabled?:false };
export type VectorPaintEntry =
  | Common & {kind:'fill'; color:string; opacity?:number}
  | Common & {kind:'gradient'; gradient:VectorGradient; opacity?:number}
  | Common & {kind:'pattern'; pattern:VectorPattern; opacity?:number}
  | Common & {kind:'stroke'; stroke:string; width:number; strokeStyle?:VectorStrokeStyle};

type LegacyPaint = {
  closed:boolean; fill:string; gradient?:VectorGradient; stroke:string; width:number; strokeStyle?:VectorStrokeStyle;
};

const color=(value:unknown)=>{
  if(typeof value!=='string'||!/^#[\da-f]{6}$/i.test(value))throw new Error('Paint color must be #rrggbb.');
  return value;
};
const number=(value:unknown,min:number,max:number,key:string)=>{
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw new Error(`Invalid paint ${key}.`);
  return value;
};

export function validateVectorPaintStack(value:unknown):VectorPaintEntry[] {
  if(!Array.isArray(value)||value.length<1||value.length>MAX_VECTOR_PAINTS)throw new Error('Use 1–6 vector paints.');
  return value.map((entry:unknown):VectorPaintEntry=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry))throw new Error('Invalid paint entry.');
    const p=entry as Record<string,unknown>;
    if(p.enabled!==undefined&&typeof p.enabled!=='boolean')throw new Error('Invalid paint visibility.');
    const state=p.enabled===false?{enabled:false as const}:{};
    const allowed=['kind','enabled',...(p.kind==='fill'?['color','opacity']:p.kind==='gradient'?['gradient','opacity']:p.kind==='pattern'?['pattern','opacity']:['stroke','width','strokeStyle'])];
    if(Object.keys(p).some(key=>!allowed.includes(key)))throw new Error('Unknown field in vector paint.');
    if(p.kind==='stroke')return {...state,kind:'stroke',stroke:color(p.stroke),width:number(p.width,0,80,'stroke width'),
      ...(p.strokeStyle===undefined?{}:{strokeStyle:validateVectorStroke(p.strokeStyle)})};
    const opacity=p.opacity===undefined?{}:{opacity:number(p.opacity,0,1,'opacity')};
    if(p.kind==='fill')return {...state,...opacity,kind:'fill',color:color(p.color)};
    if(p.kind==='gradient')return {...state,...opacity,kind:'gradient',gradient:validateVectorGradient(p.gradient)};
    if(p.kind==='pattern')return {...state,...opacity,kind:'pattern',pattern:validateVectorPattern(p.pattern)};
    throw new Error('Unknown vector paint type.');
  });
}

/** Promote the existing look, with only one copy of each treatment in the resulting path. */
export function promoteVectorPaintStack(path:LegacyPaint) {
  const stack:VectorPaintEntry[]=[];
  if(path.closed&&path.gradient)stack.push({kind:'gradient',gradient:path.gradient});
  else if(path.closed&&path.fill!=='none')stack.push({kind:'fill',color:path.fill});
  if(path.stroke!=='none')stack.push({kind:'stroke',stroke:path.stroke,width:path.width,
    ...(path.strokeStyle===undefined?{}:{strokeStyle:path.strokeStyle})});
  if(!stack.length)stack.push({kind:'stroke',enabled:false,stroke:'#66e0c2',width:4});
  return {paintStack:validateVectorPaintStack(stack),fill:'none',gradient:undefined,stroke:'none',width:0,strokeStyle:undefined};
}

export function moveVectorPaint(entries:readonly VectorPaintEntry[],index:number,to:number):VectorPaintEntry[]{
  const stack=validateVectorPaintStack(entries);
  if(!Number.isInteger(index)||!Number.isInteger(to)||index<0||to<0||index>=stack.length||to>=stack.length||index===to)return stack;
  const [item]=stack.splice(index,1);
  stack.splice(to,0,item);
  return stack;
}

export function vectorPaintDefinition(entries:readonly VectorPaintEntry[],closed:boolean,id:string){
  if(!/^[\w-]+$/.test(id))throw new Error('Invalid vector paint identifier.');
  return validateVectorPaintStack(entries).flatMap<Layer>((entry,index)=>{
    if(entry.enabled===false)return [];
    if(entry.kind==='stroke')return vectorStrokeVisible(entry)?
      [{index,props:{fill:'none',...vectorStrokeProps(entry)},paint:entry}]:[];
    if(!closed||(entry.opacity??1)===0)return [];
    if(entry.kind==='gradient'&&editableVectorGradient(entry.gradient).stops.every(stop=>stop.opacity===0))return [];
    const gradientId=`${id}-paint-${index}`;
    const patternId=`${id}-pattern-${index}`;
    return [{index,props:{fill:entry.kind==='fill'?entry.color:`url(#${entry.kind==='pattern'?patternId:gradientId})`,stroke:'none',fillOpacity:entry.opacity},
      paint:entry,...(entry.kind==='gradient'?{gradientId}:entry.kind==='pattern'?{patternId}:{})}];
  });
}

/** Receives geometry only from Vector Forge's validated pathData. */
export function vectorPaintStackSvg(entries:readonly VectorPaintEntry[],closed:boolean,id:string,d:string,fillRule?:'evenodd'|'nonzero',origin?:VectorPatternOrigin):string{
  if(!/^[MLCZ\d\s.eE+\-]*$/.test(d))throw new Error('Invalid Vector Forge geometry.');
  if(fillRule!==undefined&&fillRule!=='evenodd'&&fillRule!=='nonzero')throw new Error('Invalid vector paint fill rule.');
  const layers=vectorPaintDefinition(entries,closed,id);
  const defs=layers.flatMap(layer=>layer.paint.kind==='gradient'?[vectorGradientSvg(layer.paint.gradient,layer.gradientId!)]:
    layer.paint.kind==='pattern'?[vectorPatternSvg(layer.paint.pattern,layer.patternId!,origin)]:[]).join('');
  return `<g>${defs?`<defs>${defs}</defs>`:''}${layers.map(layer=>layer.paint.kind==='stroke'?
    `<path d="${d}" fill="none" ${vectorStrokeAttributes(layer.paint)}/>`:
    `<path d="${d}" fill="${layer.props.fill}" stroke="none"${fillRule?` fill-rule="${fillRule}"`:''}${layer.paint.opacity===undefined?'':` fill-opacity="${layer.paint.opacity}"`}/>`).join('')}</g>`;
}

export function vectorPaintStackVisible(entries:readonly VectorPaintEntry[],closed:boolean):boolean {
  return vectorPaintDefinition(entries,closed,'visibility').length>0;
}

import {MAX_VECTOR_PATHS} from './vectorLimits';
import { generatedArtworkFootprint } from './vectorComposition';
import { editableVectorGradient } from './vectorGradient';
import { visibleVectorPaint } from './vectorPaintExtent';
import type { VectorGraphic, VectorPath } from './vectorForge';

/** Optional machine-checkable constraints accompanying a director's natural-language brief.
 * Coordinates refer to the existing 1000×1000 artwork, not to video pixels. */
export interface VectorPartRequirement {
  name: string;
  /** At least this many independently editable, painted paths bearing the part name. */
  minPaths?: number;
  /** Allowed region of the part's combined visible bounds centre. */
  region?: { left: number; top: number; right: number; bottom: number };
  /** Minimum largest dimension of the combined visible geometry, in artwork units. */
  minSpan?: number;
  /** Every stated color must occur in one of the part's visible native paints. */
  colors?: readonly string[];
}
export interface VectorGenerationContract { parts: readonly VectorPartRequirement[]; }
const normalize = (value:string) => value.normalize('NFC').trim().toLowerCase();
const coordinate = (n:unknown) => typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1000;
const MAX_REQUIRED_PARTS=20; // Four objects, at most five required parts per object (planner union).
const hex = /^#[\da-f]{6}$/i;

export function freezeVectorGenerationContract(input:VectorGenerationContract):Readonly<VectorGenerationContract>{
  if(!input||!Array.isArray(input.parts)||!input.parts.length||input.parts.length>MAX_REQUIRED_PARTS)
    throw Error(`A vector direction must specify 1–${MAX_REQUIRED_PARTS} required parts.`);
  const names=new Set<string>();
  const parts:VectorPartRequirement[]=input.parts.map(part=>{
    if(!part||typeof part.name!=='string'||!part.name.trim()||part.name.trim().length>80||/[\p{Cc}\p{Cf}]/u.test(part.name))
      throw Error('Each required vector part needs a short name.');
    const name=part.name.trim(),key=normalize(name);
    if(names.has(key))throw Error('Required vector part names must be distinct.');
    names.add(key);
    const minPaths=part.minPaths??1,minSpan=part.minSpan??18;
    if(!Number.isInteger(minPaths)||minPaths<1||minPaths>MAX_VECTOR_PATHS||!coordinate(minSpan)||minSpan<=0)
      throw Error('Invalid required vector part geometry limits.');
    const region=part.region;
    if(region&&(![region.left,region.top,region.right,region.bottom].every(coordinate)||region.left>=region.right||region.top>=region.bottom))
      throw Error('A vector part region must be a positive rectangle inside the artwork.');
    if(part.colors&&(!Array.isArray(part.colors)||part.colors.length>8||part.colors.some((c:string)=>typeof c!=='string'||!hex.test(c))))
      throw Error('Required vector colors must be six-digit hex values.');
    return Object.freeze({name,minPaths,minSpan,...(region?{region:Object.freeze({...region})}:{}),
      ...(part.colors?{colors:Object.freeze([...new Set<string>(part.colors.map((c:string)=>c.toLowerCase()))])}:{})});
  });
  if(parts.reduce((n,part)=>n+(part.minPaths??1),0)>MAX_VECTOR_PATHS)throw Error('Required editable parts exceed the drawing path budget.');
  return Object.freeze({parts:Object.freeze(parts)});
}

function colorsOf(path:VectorPath):Set<string>{
  const colors=new Set<string>();
  const add=(color:string)=>{if(hex.test(color))colors.add(color.toLowerCase());};
  const gradient=(g:NonNullable<VectorPath['gradient']>)=>{
    for(const stop of editableVectorGradient(g).stops)if((stop.opacity??1)>0)add(stop.color);
  };
  if(path.paintStack){
    for(const paint of path.paintStack){
      if(paint.enabled===false)continue;
      if(paint.kind==='stroke'){if(paint.width>0&&(paint.strokeStyle?.opacity??1)>0)add(paint.stroke);continue;}
      if(!path.closed||(paint.opacity??1)===0)continue;
      if(paint.kind==='fill')add(paint.color);
      else if(paint.kind==='gradient')gradient(paint.gradient);
      else {add(paint.pattern.foreground);add(paint.pattern.background);}
    }
  }else{
    if(path.closed){if(path.gradient)gradient(path.gradient);else add(path.fill);}
    if(path.width>0&&(path.strokeStyle?.opacity??1)>0)add(path.stroke);
  }
  return colors;
}

export class VectorContractError extends Error{
  constructor(readonly violations:readonly string[]){super('The drawing did not meet required part constraints: '+violations.join('; '));this.name='VectorContractError';}
}

/** Structural acceptance, not semantic image recognition or a visual-quality score. */
export function assertVectorGenerationContract(graphic:VectorGraphic,contract:Readonly<VectorGenerationContract>):void{
  const violations:string[]=[];
  for(const [index,part] of contract.parts.entries()){
    const key=normalize(part.name);
    const matches=graphic.paths.flatMap(path=>{
      const name=normalize(path.name);
      if((name!==key&&!name.startsWith(key+' / '))||!visibleVectorPaint(path))return [];
      const bounds=generatedArtworkFootprint({title:graphic.title,paths:[path]});
      return bounds?[{path,bounds}]:[];
    });
    const prefix=`Part ${index+1}`;
    if(matches.length<(part.minPaths??1)){violations.push(prefix+' has too few visible editable paths');continue;}
    const left=Math.min(...matches.map(item=>item.bounds.minX)),right=Math.max(...matches.map(item=>item.bounds.maxX));
    const top=Math.min(...matches.map(item=>item.bounds.minY)),bottom=Math.max(...matches.map(item=>item.bounds.maxY));
    if(Math.max(right-left,bottom-top)<(part.minSpan??18))violations.push(prefix+' is too small');
    const x=(left+right)/2,y=(top+bottom)/2,r=part.region;
    if(r&&(x<r.left||x>r.right||y<r.top||y>r.bottom))violations.push(prefix+' is outside its specified region');
    const colors=new Set(matches.flatMap(item=>[...colorsOf(item.path)]));
    if(part.colors?.some(color=>!colors.has(color.toLowerCase())))violations.push(prefix+' is missing required visible paint colors');
  }
  if(violations.length)throw new VectorContractError(violations);
}

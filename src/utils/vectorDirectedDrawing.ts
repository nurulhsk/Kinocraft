import {MAX_VECTOR_PATHS} from './vectorLimits';
import { assertGeneratedArtwork, generatedArtworkFootprint } from './vectorComposition';
import { createKinoVectorDocument,type KinoVectorDocument } from './vectorForgeDocument';
import { makeVectorPrimitive,type VectorPrimitiveSpec } from './vectorPrimitives';
import { assertVectorGenerationContract,freezeVectorGenerationContract,type VectorGenerationContract } from './vectorGenerationContract';
import type { VectorGraphic,VectorPath } from './vectorForge';

type Style=Omit<VectorPath,'name'|'nodes'|'closed'|'contours'|'pathId'|'hidden'|'locked'>;
export type VectorDrawingInstruction =
 | {kind:'path';path:VectorPath}
 | {kind:'primitive';id:string;name:string;shape:VectorPrimitiveSpec;style:Style};

/** How PulseCut wants one addressable part of the artwork to move. Additive
 * contract extension: directions without parts/timing compile exactly as before. */
export type VectorAnimationKind =
 | 'none'|'fade'|'rise'|'fall'|'slide-left'|'slide-right'|'pop'|'zoom-in'
 | 'rotate-in'|'draw-on'|'float'|'pulse'|'sway'|'spin-slow'|'shimmer';
export interface VectorAnimationIntent {
 kind:VectorAnimationKind;
 /** Seconds after the scene (or direction timing start) before this part moves. */
 delaySec?:number;
 durationSec?:number;
 easing?:'ease-out'|'ease-in'|'ease-in-out'|'elastic'|'bounce'|'spring'|'linear';
 /** Looping ambient motion after the entrance, when the part should keep living. */
 loop?:'none'|'float'|'pulse'|'bob'|'sway'|'spin-slow'|'heartbeat'|'shimmer';
}
export type VectorPartRole='background'|'shadow'|'subject'|'detail'|'highlight'|'accent';
/** One independently animatable layer of a directed drawing. `name` is the part
 * name prefix shared by its paths ("Optical lens", "Optical lens / glass", …),
 * matching the generation-contract naming rule. */
export interface VectorPartDirection {
 /** Stable machine identity, unique within the direction. */
 id:string;
 name:string;
 role?:VectorPartRole;
 /** Intended region in 1000×1000 artwork units; the part's bounds centre must land inside. */
 placement?:{left:number;top:number;right:number;bottom:number};
 /** Intended palette for this part (six-digit hex). */
 palette?:readonly string[];
 /** Stacking order relative to the other parts; higher paints in front. */
 zIndex:number;
 animation?:VectorAnimationIntent;
}
export interface VectorDirectionTiming {
 /** Scene-relative start of the whole graphic, seconds. */
 startSec:number;
 durationSec:number;
}
export interface VectorDrawingDirection {
 version:1; title:string; description?:string; commands:readonly VectorDrawingInstruction[];
 groups?:VectorGraphic['groups']; clips?:VectorGraphic['clips']; requirements?:VectorGenerationContract;
 /** Additive: per-part identity/placement/palette/layering/animation for PulseCut. */
 parts?:readonly VectorPartDirection[];
 timing?:VectorDirectionTiming;
 /** Additive: scene palette the artwork was directed in (six-digit hex). */
 palette?:readonly string[];
}

const hex=/^#[\da-f]{6}$/i;
const partId=/^[a-z][a-z0-9_-]{0,63}$/i;
const animationKinds=new Set<string>(['none','fade','rise','fall','slide-left','slide-right','pop','zoom-in','rotate-in','draw-on','float','pulse','sway','spin-slow','shimmer']);
const easings=new Set<string>(['ease-out','ease-in','ease-in-out','elastic','bounce','spring','linear']);
const loops=new Set<string>(['none','float','pulse','bob','sway','spin-slow','heartbeat','shimmer']);
const roles=new Set<string>(['background','shadow','subject','detail','highlight','accent']);
const seconds=(value:unknown,max:number)=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=max;
const paletteOf=(value:readonly string[]|undefined,label:string)=>{
 if(value===undefined)return undefined;
 if(!Array.isArray(value)||value.length<1||value.length>12||value.some(c=>typeof c!=='string'||!hex.test(c)))
  throw Error(label+' palette must be 1–12 six-digit hex colors.');
 return Object.freeze([...new Set(value.map(c=>c.toLowerCase()))]);
};

/** Validate and freeze the additive part/timing/palette direction. Pure and
 * deterministic; throws rather than silently dropping a director's intent. */
export function freezeVectorPartDirections(direction:VectorDrawingDirection):Readonly<{
 parts:readonly Readonly<VectorPartDirection>[];timing?:Readonly<VectorDirectionTiming>;palette?:readonly string[];
}>{
 const palette=paletteOf(direction.palette,'Direction');
 let timing:Readonly<VectorDirectionTiming>|undefined;
 if(direction.timing!==undefined){
  const t=direction.timing;
  if(!t||!seconds(t.startSec,3600)||!seconds(t.durationSec,3600)||t.durationSec<=0)
   throw Error('Direction timing needs a non-negative start and a positive duration in seconds.');
  timing=Object.freeze({startSec:t.startSec,durationSec:t.durationSec});
 }
 if(direction.parts===undefined)return Object.freeze({parts:Object.freeze([]),...(timing?{timing}:{}),...(palette?{palette}:{})});
 if(!Array.isArray(direction.parts)||direction.parts.length<1||direction.parts.length>20)
  throw Error('A drawing direction may address 1–20 animatable parts.');
 const ids=new Set<string>(),names=new Set<string>();
 const parts=direction.parts.map(part=>{
  if(!part||typeof part.id!=='string'||!partId.test(part.id))throw Error('Each directed part needs a stable ID.');
  if(ids.has(part.id))throw Error('Directed part IDs must be distinct.');
  ids.add(part.id);
  if(typeof part.name!=='string'||!part.name.trim()||part.name.trim().length>80||/[\p{Cc}\p{Cf}]/u.test(part.name))
   throw Error('Each directed part needs a short name.');
  const name=part.name.trim(),key=name.normalize('NFC').toLowerCase();
  if(names.has(key))throw Error('Directed part names must be distinct.');
  names.add(key);
  if(part.role!==undefined&&!roles.has(part.role))throw Error('Unknown directed part role.');
  if(!Number.isInteger(part.zIndex)||part.zIndex<-100||part.zIndex>100)
   throw Error('Directed part zIndex must be an integer between -100 and 100.');
  const placement=part.placement;
  if(placement&&(![placement.left,placement.top,placement.right,placement.bottom].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1000)
   ||placement.left>=placement.right||placement.top>=placement.bottom))
   throw Error('Directed part placement must be a positive rectangle inside the artwork.');
  const animation=part.animation;
  if(animation!==undefined){
   if(!animation||!animationKinds.has(animation.kind))throw Error('Unknown directed part animation.');
   if(animation.delaySec!==undefined&&!seconds(animation.delaySec,3600))throw Error('Directed part animation delay is invalid.');
   if(animation.durationSec!==undefined&&(!seconds(animation.durationSec,3600)||animation.durationSec<=0))
    throw Error('Directed part animation duration is invalid.');
   if(animation.easing!==undefined&&!easings.has(animation.easing))throw Error('Unknown directed part easing.');
   if(animation.loop!==undefined&&!loops.has(animation.loop))throw Error('Unknown directed part loop animation.');
  }
  return Object.freeze({id:part.id,name,...(part.role?{role:part.role}:{}),
   ...(placement?{placement:Object.freeze({...placement})}:{}),
   ...(part.palette?{palette:paletteOf(part.palette,'Part')}:{}),
   zIndex:part.zIndex,...(animation?{animation:Object.freeze({...animation})}:{})});
 });
 return Object.freeze({parts:Object.freeze(parts),...(timing?{timing}:{}),...(palette?{palette}:{})});
}

/** Addressable layer manifest for a compiled direction: every directed part with
 * the exact path IDs it owns, its bounds and its animation/timing intent, so
 * PulseCut (or any motion engine) can animate layers without guessing. */
export interface VectorLayerManifestEntry {
 id:string;name:string;role?:VectorPartRole;zIndex:number;
 pathIds:readonly string[];
 bounds:{left:number;top:number;right:number;bottom:number};
 palette?:readonly string[];
 animation?:VectorAnimationIntent;
}
export function vectorDirectionManifest(direction:VectorDrawingDirection,graphic:VectorGraphic):readonly VectorLayerManifestEntry[]{
 const frozen=freezeVectorPartDirections(direction);
 return frozen.parts.map(part=>{
  const key=part.name.normalize('NFC').toLowerCase();
  const owned=graphic.paths.filter(path=>{
   const name=path.name.normalize('NFC').trim().toLowerCase();
   return name===key||name.startsWith(key+' / ');
  });
  if(!owned.length)throw Error(`Directed part "${part.name}" owns no paths in the compiled artwork.`);
  const footprint=generatedArtworkFootprint({title:graphic.title,paths:owned});
  if(!footprint)throw Error(`Directed part "${part.name}" has no visible geometry.`);
  const bounds={left:footprint.minX,top:footprint.minY,right:footprint.maxX,bottom:footprint.maxY};
  if(part.placement){
   const x=(bounds.left+bounds.right)/2,y=(bounds.top+bounds.bottom)/2,r=part.placement;
   if(x<r.left||x>r.right||y<r.top||y>r.bottom)
    throw Error(`Directed part "${part.name}" landed outside its directed placement.`);
  }
  return {id:part.id,name:part.name,...(part.role?{role:part.role}:{}),zIndex:part.zIndex,
   pathIds:Object.freeze(owned.map(path=>path.pathId??'')),bounds,
   ...(part.palette?{palette:part.palette}:{}),...(part.animation?{animation:part.animation}:{})};
 }).sort((a,b)=>a.zIndex-b.zIndex);
}

/** Pure execution of a PulseCut drawing direction: no AI calls, network, templates or random output. */
export function compileVectorForgeDirection(direction:VectorDrawingDirection):KinoVectorDocument{
 if(!direction||direction.version!==1||!Array.isArray(direction.commands)||direction.commands.length<1||direction.commands.length>MAX_VECTOR_PATHS)
  throw Error(`Expected a version 1 drawing direction with 1–${MAX_VECTOR_PATHS} editable commands.`);
 freezeVectorPartDirections(direction);
 const paths=direction.commands.map((command,index)=>{
  try{
   if(command.kind==='path')return structuredClone(command.path);
   if(command.kind!=='primitive')throw Error('Unknown drawing command.');
   if(typeof command.id!=='string'||!command.id||typeof command.name!=='string'||!command.name.trim())throw Error('Primitive needs an ID and name.');
   const primitive=makeVectorPrimitive(command.shape,command.style);
   const {fill,stroke,width,...style}=command.style;
   return {...primitive,...structuredClone(style),fill,stroke,width,name:command.name,pathId:command.id};
  }catch(error){throw Error(`Drawing command ${index+1} failed: ${error instanceof Error?error.message:'invalid geometry'}`);}
 });
 const result=createKinoVectorDocument({title:direction.title,...(direction.description===undefined?{}:{description:direction.description}),paths,
  ...(direction.groups?{groups:structuredClone(direction.groups)}:{}),...(direction.clips?{clips:structuredClone(direction.clips)}:{})});
 assertGeneratedArtwork(result.graphic,18);
 if(direction.requirements)assertVectorGenerationContract(result.graphic,freezeVectorGenerationContract(direction.requirements));
 if(direction.parts)vectorDirectionManifest(direction,result.graphic);
 return result;
}

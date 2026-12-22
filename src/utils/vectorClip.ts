import {MAX_VECTOR_PATHS} from './vectorLimits';
import {vectorInnerShadowActive} from './vectorInnerShadow';
import type {VectorGraphic,VectorPath} from './vectorForge';

/** Artboard-space clipping. Refers to path indices; order changes must call remapVectorClips. */
export type VectorClip={target:number;source:number;rule?:'nonzero'|'evenodd'};
export type ClippedVectorGraphic=VectorGraphic&{clips?:VectorClip[]};
export type ClipDefinition={id:string;d:string;rule:'nonzero'|'evenodd';sourceRef?:string};
export type ClipPlan={definitions:ClipDefinition[];references:(string|undefined)[]};
const maxPaths=MAX_VECTOR_PATHS;
const validIndex=(index:unknown,length:number):index is number=>typeof index==='number'&&Number.isInteger(index)&&index>=0&&index<length;

export function validateVectorClips(value:unknown, paths:readonly VectorPath[]):VectorClip[]|undefined{
 if(value===undefined)return;
 if(!Array.isArray(value)||value.length>maxPaths||value.length>paths.length)throw Error('Invalid vector clip list.');
 const targets=new Set<number>();
 const result=value.map((clip:unknown):VectorClip=>{
  if(!clip||typeof clip!=='object'||Array.isArray(clip))throw Error('Invalid vector clip.');
  const {source,target,rule}=clip as Record<string,unknown>;
  if(!validIndex(source,paths.length)||!validIndex(target,paths.length)||source===target)throw Error('Choose another path for clipping.');
  if(!paths[source].closed||paths[source].nodes.length<3)throw Error('The clipping source must be a closed path.');
  const paint=paths[target];
  if((paint.shadow?.opacity??0)>0||((paint.glow?.opacity??0)>0&&(paint.glow?.radius??0)>0))
   throw Error('Shadow and glow are not supported on clipped artwork. The drawing was not changed.');
  if(vectorInnerShadowActive(paint.innerShadow))throw Error('Inner shadow is not supported on clipped artwork. The drawing was not changed.');
  if(targets.has(target))throw Error('Only one clip is supported per path.');
  if(rule!==undefined&&rule!=='nonzero'&&rule!=='evenodd')throw Error('Invalid clipping rule.');
  targets.add(target);
  return rule===undefined?{source,target}:{source,target,rule};
 });
 if(result.some(({source})=>targets.has(source)))throw Error('A clipped path cannot also be a clipping source.');
 return result.length?result:undefined;
}

export function setVectorClip(graphic:ClippedVectorGraphic,target:number,source?:number,rule?:VectorClip['rule']):ClippedVectorGraphic{
 if(!validIndex(target,graphic.paths.length))throw Error('Choose the path to clip.');
 const clips=(graphic.clips??[]).filter(clip=>clip.target!==target);
 if(source!==undefined)clips.push({target,source,rule});
 return {...graphic,clips:validateVectorClips(clips,graphic.paths)};
}

export const isVectorClipLinked=(graphic:ClippedVectorGraphic,index:number)=>Boolean(graphic.clips?.some(c=>c.target===index||c.source===index));

export function replaceVectorPathsPreservingClips(graphic:ClippedVectorGraphic,paths:VectorPath[]):ClippedVectorGraphic{
 // Existing path objects that survive structural edits retain their links.
 if(!graphic.clips?.length)return {...graphic,paths};
 const index=new Map(paths.map((p,i)=>[p,i]));
 const clips=graphic.clips.flatMap(clip=>{
  const source=index.get(graphic.paths[clip.source]),target=index.get(graphic.paths[clip.target]);
  return source===undefined||target===undefined?[]:[{...clip,source,target}];
 });
 const validated=validateVectorClips(clips,paths);
 const {clips:_,...base}=graphic;
 return {...base,paths,...(validated?{clips:validated}:{})};
}

/** Topology edits are not defined for a clipped target or shared mask. */
export function replaceUnlinkedVectorPath(graphic:ClippedVectorGraphic,index:number,replacement:VectorPath[]):ClippedVectorGraphic{
 if(!validIndex(index,graphic.paths.length)||replacement.length<1||graphic.paths.length-1+replacement.length>maxPaths)
  throw Error('Invalid editable path replacement.');
 if(isVectorClipLinked(graphic,index))throw Error('This path is part of a clipping link and cannot be split or replaced.');
 return replaceVectorPathsPreservingClips(graphic,[...graphic.paths.slice(0,index),...replacement,...graphic.paths.slice(index+1)]);
}

/** Accept old indices in their new order. Omitted paths and any incident clip are removed. */
export function remapVectorClips(graphic:ClippedVectorGraphic,oldIndices:readonly number[]):ClippedVectorGraphic{
 if(!oldIndices.length||new Set(oldIndices).size!==oldIndices.length||!oldIndices.every(i=>validIndex(i,graphic.paths.length)))throw Error('Invalid vector path order.');
 return replaceVectorPathsPreservingClips(graphic,oldIndices.map(i=>graphic.paths[i]));
}

/** Shared declarative plan for SVG in React preview and serialized SVG export. */
export const vectorNativeClipSourceId=(index:number)=>'forge-clip-source-'+index;
export const isVectorNativeClipSourceId=(id:string)=>/^forge-clip-source-(?:[0-9]|[1-3][0-9])$/.test(id);

export function vectorClipPlan(graphic:ClippedVectorGraphic,prefix:string,toPathData:(p:VectorPath)=>string,nativeSourceIds=false):ClipPlan{
 if(!/^[A-Za-z][A-Za-z0-9_-]{0,80}$/.test(prefix))throw Error('Invalid vector clip SVG ID prefix.');
 const references:(string|undefined)[]=Array.from({length:graphic.paths.length});
 const definitions:ClipDefinition[]=[],sources=new Map<string,string>();
 for(const clip of validateVectorClips(graphic.clips,graphic.paths)??[]){
  const rule=clip.rule??'nonzero',key=clip.source+':'+rule;
  let id=sources.get(key);
  if(!id){
   id=prefix+'-clip-'+clip.target;sources.set(key,id);
   definitions.push({id,d:toPathData(graphic.paths[clip.source]),rule,...(nativeSourceIds?{sourceRef:vectorNativeClipSourceId(clip.source)}:{})});
  }
  references[clip.target]='url(#'+id+')';
 }
 return {definitions,references};
}

const attribute=(v:string)=>v.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
export function vectorClipDefsSvg(plan:ClipPlan):string{
 return plan.definitions.map(({id,d,rule,sourceRef})=>{
  if(sourceRef!==undefined&&!isVectorNativeClipSourceId(sourceRef))throw Error('Invalid native clip source identifier.');
  const marker=sourceRef?' data-kinocraft-source="'+sourceRef+'"':'';
  return `<clipPath id="${attribute(id)}" clipPathUnits="userSpaceOnUse"${marker}><path d="${attribute(d)}" clip-rule="${rule==='evenodd'?'evenodd':'nonzero'}" /></clipPath>`;
 }).join('');
}

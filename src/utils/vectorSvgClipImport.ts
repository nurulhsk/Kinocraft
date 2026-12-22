import {MAX_VECTOR_PATHS} from './vectorLimits';
import {isVectorNativeClipSourceId,validateVectorClips,type VectorClip} from './vectorClip';
import {pathData,type VectorFillRule,type VectorPath} from './vectorForge';

const validId=/^[A-Za-z_][A-Za-z_0-9-]{0,99}$/;
const clipRef=/^url\(\s*#([A-Za-z_][A-Za-z_0-9-]{0,99})\s*\)$/;
const fail=(details:string):never=>{throw new Error('SVG import: '+details);};
export type SvgClipShape={path:VectorPath;rule:VectorFillRule;sourceRef?:string};
export function svgNativeClipSourceRef(value:string|undefined){
 if(value!==undefined&&!isVectorNativeClipSourceId(value))return fail('Invalid native clip source identifier.');
 return value;
}
export function svgClipId(ref:string|undefined){
 if(ref===undefined||ref.trim()==='none')return undefined;
 const m=clipRef.exec(ref.trim());
 if(!m)return fail('Clipping only accepts a local url(#id) reference.');
 return m[1];
}
export function svgClipRule(rule:string|undefined,fallback:VectorFillRule='nonzero'):VectorFillRule{
 if(rule===undefined)return fallback;
 if(rule!=='nonzero'&&rule!=='evenodd')return fail('Invalid SVG clip rule.');
 return rule;
}
export function validateSvgClipDeclaration(id:string|undefined,units:string|undefined):string{
 if(!id||!validId.test(id))return fail('Clip path needs a valid local identifier.');
 if(units!==undefined&&units!=='userSpaceOnUse')return fail('Only user-space clip path units are editable.');
 return id;
}

export function resolveSvgClips(paths:VectorPath[],refs:readonly (string|undefined)[],definitions:ReadonlyMap<string,SvgClipShape>,elementIds:readonly (string|undefined)[]=[]){
 const clips:VectorClip[]=[],sources=new Map<string,number>();
 for(const [target,id] of refs.entries()){
  if(!id)continue;
  const definition=definitions.get(id);
  if(!definition)return fail('A referenced local clip path was not found.');
  let source=sources.get(id);
  if(source===undefined){
   if(definition.sourceRef){
    const matches=elementIds.flatMap((value,index)=>value===definition.sourceRef?[index]:[]);
    if(matches.length!==1)return fail('Native clip source geometry is missing or ambiguous.');
    source=matches[0];
    const linked=paths[source];
    if(!linked?.closed||pathData(linked)!==pathData(definition.path)){
     return fail('Native clip source geometry does not match the clip definition.');
    }
   }else{
    if(paths.length>=MAX_VECTOR_PATHS)return fail(`The drawing and clipping sources exceed ${MAX_VECTOR_PATHS} editable paths.`);
    source=paths.length;paths.push(definition.path);
   }
   sources.set(id,source);
  }
  clips.push({target,source,rule:definition.rule});
 }
 return validateVectorClips(clips,paths);
}

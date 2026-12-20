import {validateVectorClips,type VectorClip} from './vectorClip';
import type {VectorFillRule,VectorPath} from './vectorForge';

const validId=/^[A-Za-z_][A-Za-z_0-9-]{0,99}$/;
const clipRef=/^url\(\s*#([A-Za-z_][A-Za-z_0-9-]{0,99})\s*\)$/;
const fail=(details:string):never=>{throw new Error('SVG import: '+details);};
export type SvgClipShape={path:VectorPath;rule:VectorFillRule};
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

export function resolveSvgClips(paths:VectorPath[],refs:readonly (string|undefined)[],definitions:ReadonlyMap<string,SvgClipShape>){
 const clips:VectorClip[]=[],sources=new Map<string,number>();
 for(const [target,id] of refs.entries()){
  if(!id)continue;
  const definition=definitions.get(id);
  if(!definition)return fail('A referenced local clip path was not found.');
  let source=sources.get(id);
  if(source===undefined){
   if(paths.length>=40)return fail('The drawing and clipping sources exceed 40 editable paths.');
   source=paths.length;sources.set(id,source);paths.push(definition.path);
  }
  clips.push({target,source,rule:definition.rule});
 }
 return validateVectorClips(clips,paths);
}

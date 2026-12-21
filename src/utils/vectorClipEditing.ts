import {setVectorClip,type VectorClip} from './vectorClip';
import {validateVectorGraphic,type VectorGraphic} from './vectorForge';

export type VectorClipEdit={kind:'link';source:number;rule:NonNullable<VectorClip['rule']>;hideMaskPaint:boolean}|{kind:'unlink'};
export function editableVectorMaskIndices(graphic:VectorGraphic,target:number):number[]{
 const clippedTargets=new Set(graphic.clips?.map(c=>c.target));
 return graphic.paths.flatMap((p,i)=>i!==target&&p.closed&&p.nodes.length>=3&&!clippedTargets.has(i)?[i]:[]);
}

/** Pure preview: changes are not committed until the caller accepts the returned snapshot. */
export function previewVectorClipEdit(graphic:VectorGraphic,target:number,action:VectorClipEdit):VectorGraphic{
 if(graphic.paths[target]?.locked)throw Error('Unlock the target path before editing its clip.');
 const existing=graphic.clips?.find(link=>link.target===target);
 if(action.kind==='unlink'){
  if(!existing)throw Error('This path has no clipping link to remove.');
  const next=setVectorClip(graphic,target);
  validateVectorGraphic(next);
  return next;
 }
 if(!editableVectorMaskIndices(graphic,target).includes(action.source))throw Error('Choose a different closed path that is not itself clipped.');
 const mask=graphic.paths[action.source];
 const hide=action.hideMaskPaint&&!mask.hidden&&mask.appearance?.opacity!==0;
 if(hide&&mask.locked)throw Error('Unlock the mask before changing its paint.');
 if(existing?.source===action.source&&(existing.rule??'nonzero')===action.rule&&!hide)throw Error('The clipping link is already set this way.');
 let next=setVectorClip(graphic,target,action.source,action.rule);
 if(hide){
  const paths=next.paths.map((p,i)=>i===action.source?{...p,appearance:{...p.appearance,opacity:0}}:p);
  next={...next,paths};
 }
 validateVectorGraphic(next);
 return next;
}

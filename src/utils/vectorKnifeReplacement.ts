import {isVectorClipLinked,replaceUnlinkedVectorPath} from './vectorClip';
import {validateVectorGraphic,type VectorGraphic,type VectorPath} from './vectorForge';

export function vectorKnifeTargetRestriction(graphic:VectorGraphic,index:number):string{
  const source=Number.isInteger(index)?graphic.paths[index]:undefined;
  if(!source)return 'Choose one editable path to cut.';
  if(source.locked)return 'Unlock this path before cutting.';
  if(source.hidden)return 'Show this path before cutting it.';
  if(isVectorClipLinked(graphic,index))return 'This path is linked to a clip. Separate or remove the clip before cutting.';
  return '';
}

/** The first piece inherits the row identity and all pieces inherit its group.
 * Unrelated path objects and native clip links survive this operation.
 */
export function replaceVectorKnifePieces(graphic:VectorGraphic,index:number,pieces:VectorPath[]):VectorGraphic{
  const restriction=vectorKnifeTargetRestriction(graphic,index);
  if(restriction)throw new Error(restriction);
  const source=graphic.paths[index],id=source.pathId;
  const used=new Set(graphic.paths.flatMap(p=>p.pathId?[p.pathId]:[]));
  let serial=1;
  const newId=()=>{
    while(used.has('path-knife-'+serial))serial++;
    const next='path-knife-'+serial++;
    used.add(next);
    return next;
  };
  const replacements=pieces.map((piece,i):VectorPath=>({...piece,pathId:i===0&&id?id:newId()}));
  const next=replaceUnlinkedVectorPath(graphic,index,replacements);
  const groups=id?graphic.groups?.map(g=>g.members.includes(id)?
    {...g,members:g.members.flatMap(m=>m===id?replacements.map(p=>p.pathId!):[m])}:g):graphic.groups;
  const result=groups===graphic.groups?next:{...next,groups};
  validateVectorGraphic(result);
  return result;
}

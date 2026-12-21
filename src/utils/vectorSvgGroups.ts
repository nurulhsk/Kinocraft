import {validateVectorGroups,type GroupPath,type VectorGroup} from './vectorGroup';
import type {VectorGraphic} from './vectorForge';
export const vectorSvgGroupPathId=/^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
/** Metadata preserves independent layer order; grouping is not compositing. */
export function encodeNativeSvgGroups(doc:VectorGraphic,emitted:readonly GroupPath[]){
 const ids=new Set(emitted.map(p=>p.pathId));
 const groups=doc.groups?.filter(g=>g.members.every(id=>ids.has(id)));
 const present=new Set(groups?.flatMap(g=>g.members));
 const pathId=(id?:string)=>id&&vectorSvgGroupPathId.test(id)&&present.has(id)?id:undefined;
 return {
  pathId,
  rootAttribute:groups?.length?' data-kinocraft-groups="'+encodeURIComponent(JSON.stringify(groups))+'"':'',
  pathAttribute:(id?:string)=>pathId(id)?' data-kinocraft-path-id="'+id+'"':'',
 };
}
/** Metadata never defines geometry, resolves resources, or executes. */
export function decodeNativeSvgGroups(metadata:string|undefined,paths:readonly GroupPath[]):VectorGroup[]|undefined{
 if(metadata===undefined)return undefined;
 try{
  if(!metadata||metadata.length>40_000)throw Error();
  const data:unknown=JSON.parse(decodeURIComponent(metadata));
  if(!Array.isArray(data)||!data.length||data.length>20||
    data.some(g=>!g||typeof g!=='object'||Array.isArray(g)||Object.keys(g).sort().join(',')!=='id,members,name'))throw Error();
  const groups=validateVectorGroups(paths,data);
  const members=new Set(groups?.flatMap(g=>g.members));
  if(paths.some(p=>p.pathId!==undefined&&!members.has(p.pathId)))throw Error();
  return groups;
 }catch{throw Error('SVG import: Invalid or incomplete native path group metadata.');}
}

import {validateVectorClips} from './vectorClip';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {vectorMetadataText} from './vectorSvgMetadata';
import {vectorGeometryBounds} from './vectorLayout';
import {transformVectorPath,type VectorTransform} from './vectorTransform';

export type GroupPath=VectorPath&{pathId?:string;locked?:boolean;hidden?:boolean};
export type VectorGroup={id:string;name:string;members:string[]};
export type GroupGraphic=Omit<VectorGraphic,'paths'>&{paths:GroupPath[];groups?:VectorGroup[]};
type Result={ok:true;graphic:GroupGraphic}|{ok:false;message:string};
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value);
export function validateVectorGroups(paths:readonly GroupPath[],input:unknown):VectorGroup[]|undefined{
 const pathIds=new Set<string>();
 for(const {pathId} of paths){
  if(pathId===undefined)continue;
  if(!validId(pathId)||pathIds.has(pathId))throw Error('Invalid or duplicate vector path ID.');
  pathIds.add(pathId);
 }
 if(input===undefined)return;
 if(!Array.isArray(input)||input.length>20)throw Error('Invalid Vector Forge groups.');
 const groupIds=new Set<string>(), grouped=new Set<string>();
 const groups=input.map((raw:unknown):VectorGroup=>{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid vector group.');
  const {id,name,members}=raw as Record<string,unknown>;
  if(!validId(id)||groupIds.has(id)||typeof name!=='string'||!name.trim()||name.length>100||
   !Array.isArray(members)||members.length<2||members.length>paths.length)throw Error('Invalid vector group.');
  groupIds.add(id);
  for(const member of members){
   if(!validId(member)||!pathIds.has(member)||grouped.has(member))throw Error('Group paths must be unique and present.');
   grouped.add(member);
  }
  return {id,name:vectorMetadataText(name,100,'group name'),members:[...members]};
 });
 return groups.length?groups:undefined;
}
export function groupVectorPaths(graphic:GroupGraphic,indices:readonly number[],id:string,name:string):GroupGraphic{
 const selected=new Set(indices);
 if(selected.size<2||[...selected].some(i=>!Number.isInteger(i)||!graphic.paths[i]))throw Error('Select at least two existing paths.');
 validateVectorGroups(graphic.paths,graphic.groups);
 const ids=new Set(graphic.paths.flatMap(p=>p.pathId?[p.pathId]:[]));
 let seq=1;
 const paths=graphic.paths.map((p,i)=>{
  if(!selected.has(i)||p.pathId)return p;
  while(ids.has(`path-${seq}`))seq++;
  const pathId=`path-${seq++}`;ids.add(pathId);
  return {...p,pathId};
 });
 const pending=[...(graphic.groups??[]),{id,name,members:paths.filter((_,i)=>selected.has(i)).map(p=>p.pathId!)}];
 return {...graphic,paths,groups:validateVectorGroups(paths,pending)};
}
export function ungroupVectorPaths(graphic:GroupGraphic,id:string):GroupGraphic{
 if(!graphic.groups?.some(g=>g.id===id))return graphic;
 return {...graphic,groups:validateVectorGroups(graphic.paths,graphic.groups.filter(g=>g.id!==id))};
}
/** Replace the geometry of an existing row without stealing/dropping its identity. */
export function replaceGroupedPath(graphic:GroupGraphic,index:number,replacement:VectorPath):GroupGraphic{
 if(!Number.isInteger(index)||!graphic.paths[index])throw Error('Choose an existing path.');
 return {...graphic,paths:graphic.paths.map((path,i)=>i===index?{...replacement,pathId:path.pathId}:path)};
}
/** Called after host removal and any related metadata remap; dissolves groups below two members. */
export function pruneVectorGroups(graphic:GroupGraphic):GroupGraphic{
 const remaining=new Set(graphic.paths.map(p=>p.pathId));
 const groups=graphic.groups?.map(g=>({...g,members:g.members.filter(m=>remaining.has(m))})).filter(g=>g.members.length>=2);
 return {...graphic,groups:validateVectorGroups(graphic.paths,groups)};
}

/** Pure group move/scale/rotate/mirror. The shared pivot is the aggregate exact curve bounds center. */
export function transformVectorGroup(graphic:GroupGraphic,id:string,transform:VectorTransform):Result{
 const groups=validateVectorGroups(graphic.paths,graphic.groups);
 const group=groups?.find(g=>g.id===id);
 if(!group)return {ok:false,message:'Choose an existing group.'};
 const members=new Set(group.members);
 const indices=graphic.paths.flatMap((p,i)=>p.pathId&&members.has(p.pathId)?[i]:[]);
 const selected=new Set(indices);
 if((graphic.clips??[]).some(link=>selected.has(link.source)!==selected.has(link.target)))
  return {ok:false,message:'Group the mask and all artwork it clips before transforming.'};
 if(indices.some(i=>graphic.paths[i].locked))return {ok:false,message:'Unlock every group member before transforming.'};
 const bounds=indices.map(i=>vectorGeometryBounds(graphic.paths[i]));
 if(bounds.some(b=>!b))return {ok:false,message:'Finish all grouped paths first.'};
 const valid=bounds.filter(b=>b!==undefined);
 const [left,top,right,bottom]=[
  Math.min(...valid.map(b=>b.left)),Math.min(...valid.map(b=>b.top)),
  Math.max(...valid.map(b=>b.right)),Math.max(...valid.map(b=>b.bottom)),
 ];
 const op:VectorTransform=transform.kind==='translate'?transform:{...transform,pivot:transform.pivot??[(left+right)/2,(top+bottom)/2]};
 let working:VectorGraphic=graphic;
 for(const index of indices){
  const result=transformVectorPath(working,index,op);
  if(!result.ok)return result;
  working=result.graphic;
 }
 // No path was inserted, consumed or reordered; authoritative clip indices must stay intact.
 try{validateVectorClips(graphic.clips,working.paths);}
 catch(error){return {ok:false,message:error instanceof Error?error.message:'Clipping links could not be preserved.'};}
 return {ok:true,graphic:{...graphic,paths:working.paths}};
}

/** Reconcile duplicated/removed members at the editing boundary, never while reading a strict native file. */
export function reconcileGroupedArtwork(before:GroupGraphic|undefined,next:GroupGraphic|undefined):GroupGraphic|undefined{
 if(!next||before===next)return next;
 if(!next.groups?.length&&!next.paths.some(p=>p.pathId))return next;
 const oldOwners=new Map((before?.paths??[]).flatMap(p=>p.pathId?[[p.pathId,p] as const]:[]));
 const primary=new Map<string,number>();
 for(const [i,item] of next.paths.entries()){
  if(item.pathId&&(!primary.has(item.pathId)||oldOwners.get(item.pathId)===item))primary.set(item.pathId,i);
 }
 const paths=next.paths.map<GroupPath>((p,i)=>{
  if(!p.pathId){
   const previous=before?.paths[i]?.pathId;
   if(previous&&before?.paths.length===next.paths.length&&!primary.has(previous))return {...p,pathId:previous};
   return p;
  }
  if(primary.get(p.pathId)===i)return p;
  const {pathId:_removed,...copy}=p;return copy;
 });
 const present=new Set(paths.flatMap(p=>p.pathId?[p.pathId]:[]));
 const groups=next.groups?.map(group=>({...group,members:group.members.filter(id=>present.has(id))})).filter(group=>group.members.length>=2);
 return {...next,paths,groups:validateVectorGroups(paths,groups)};
}

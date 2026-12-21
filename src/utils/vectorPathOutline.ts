import type {VectorGraphic,VectorPath} from './vectorForge';
export type OutlineFields={pathId?:string;hidden?:boolean;locked?:boolean};
const validId=(v:unknown):v is string=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,63}$/i.test(v);
export function readPathOutlineFields(path:Record<string,unknown>):OutlineFields{
 const {pathId,hidden,locked}=path;
 if(pathId!==undefined&&!validId(pathId))throw Error('Invalid vector path ID.');
 if(hidden!==undefined&&typeof hidden!=='boolean'||locked!==undefined&&typeof locked!=='boolean')throw Error('Invalid path visibility or lock.');
 return {...(pathId===undefined?{}:{pathId}),...(hidden?{hidden:true}:{}),...(locked?{locked:true}:{})};
}
export function assertOutlineIds(paths:readonly OutlineFields[]){
 const ids=new Set<string>();
 for(const {pathId} of paths)if(pathId!==undefined){
  if(!validId(pathId)||ids.has(pathId))throw Error('Invalid or duplicate vector path ID.');
  ids.add(pathId);
 }
}
export const vectorPathEditable=(path:OutlineFields|undefined)=>Boolean(path&&!path.locked);
export const visibleOutlineRows=(paths:readonly VectorPath[])=>paths.flatMap((path,index)=>path.hidden?[]:[{path,index}]);
export const stripPathOutline=(path:VectorPath)=>{const {pathId:_id,hidden:_hidden,locked:_locked,...paint}=path;return paint;};

export function initializeOutline(graphic:VectorGraphic|undefined):VectorGraphic|undefined{
 if(!graphic)return;
 assertOutlineIds(graphic.paths);
 return assignOutlineIds(undefined,graphic);
}
function assignOutlineIds(before:VectorGraphic|undefined,next:VectorGraphic){
 const owners=new Map<string,VectorPath>();
 for(const p of before?.paths??[])if(p.pathId)owners.set(p.pathId,p);
 const ids=new Set<string>(),preferred=new Map<string,number>();
 for(const [i,p] of next.paths.entries()){
  if(p.pathId===undefined)continue;
  if(!validId(p.pathId))throw Error('Invalid vector path ID.');
  ids.add(p.pathId);
  if(!preferred.has(p.pathId)||owners.get(p.pathId)===p)preferred.set(p.pathId,i);
 }
 const unavailable=new Set([...ids,...owners.keys()]);
 let serial=1;
 const allocate=()=>{while(unavailable.has(`path-${serial}`))serial++;const id=`path-${serial++}`;unavailable.add(id);return id;};
 const paths=next.paths.map((p,i)=>{
  if(p.pathId&&preferred.get(p.pathId)===i)return p;
  if(p.pathId)return {...stripPathOutline(p),pathId:allocate()};
  const previous=before?.paths[i]?.pathId;
  if(previous&&before?.paths.length===next.paths.length&&!ids.has(previous)){ids.add(previous);return {...p,pathId:previous};}
  return {...p,pathId:allocate()};
 });
 return paths.every((p,i)=>p===next.paths[i])?next:{...next,paths};
}
/** Generic artwork updates cannot mutate, delete, or reorder across locked paths. Hiding is a paint-only flag. */
export function prepareOutlineEdit(before:VectorGraphic|undefined,next:VectorGraphic|undefined):VectorGraphic|undefined{
 if(before===next)return before;
 if(!next)return before?.paths.some(p=>!vectorPathEditable(p))?before:next;
 const draft=assignOutlineIds(before,next);
 if(!before)return draft;
 const prevIdx=new Map(before.paths.map((p,i)=>[p.pathId,i])),nextIdx=new Map(draft.paths.map((p,i)=>[p.pathId,i]));
 for(const [i,path] of before.paths.entries()){
  if(vectorPathEditable(path))continue;
  const j=nextIdx.get(path.pathId);
  if(j===undefined||JSON.stringify(draft.paths[j])!==JSON.stringify(path))return before;
  for(const [id,k] of prevIdx){
   const l=nextIdx.get(id);
   if(l!==undefined&&(k<i)!==(l<j))return before;
  }
 }
 return draft;
}
export function setOutlineFlag(graphic:VectorGraphic,id:string,flag:'hidden'|'locked',value:boolean):VectorGraphic{
 const index=graphic.paths.findIndex(p=>p.pathId===id);
 if(index<0||Boolean(graphic.paths[index][flag])===value)return graphic;
 return {...graphic,paths:graphic.paths.map((p,i)=>{
  if(i!==index)return p;
  const next={...p};
  if(value)next[flag]=true;else delete next[flag];
  return next;
 })};
}

export const normalizeOutlineSearch=(text:string)=>text.normalize('NFKC').replace(/[\u200B\u200C\u200D\uFEFF]/gu,'').trim().toLowerCase().replace(/\s+/gu,' ');
export function filterOutlinePaths(paths:readonly VectorPath[],query:string,status:'all'|'visible'|'hidden'|'locked'|'unlocked'){
 const words=normalizeOutlineSearch(query).split(' ').filter(Boolean);
 return paths.flatMap((path,index)=>{
  if(status==='visible'&&path.hidden||status==='hidden'&&!path.hidden||status==='locked'&&!path.locked||status==='unlocked'&&path.locked)return [];
  return words.every(token=>normalizeOutlineSearch(path.name).includes(token))?[{path,index}]:[];
 });
}

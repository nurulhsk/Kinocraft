import {MAX_VECTOR_PATHS} from './vectorLimits';
import {visibleVectorPaint} from './vectorPaintExtent';
import {vectorPathEditable} from './vectorPathOutline';
import {validateVectorGraphic,type VectorGraphic} from './vectorForge';
import {transformVectorPath,vectorAnchorBounds} from './vectorTransform';

export function savedDrawingCenter(drawing:VectorGraphic){
 if(drawing.texts?.length)throw Error('Text artwork must be opened as an editable drawing; inserting a positioned library copy with text is not supported yet.');
 const bounds=drawing.paths.map(vectorAnchorBounds);
 if(!bounds.length||bounds.some(box=>!box))throw Error('The saved art has an unfinished path.');
 const boxes=bounds.filter(box=>box!==undefined);
 return {x:(Math.min(...boxes.map(box=>box.left))+Math.max(...boxes.map(box=>box.right)))/2,
  y:(Math.min(...boxes.map(box=>box.top))+Math.max(...boxes.map(box=>box.bottom)))/2};
}
export function placeSavedDrawing(current:VectorGraphic,saved:VectorGraphic,center:{x:number;y:number}){
 if([center.x,center.y].some(v=>!Number.isFinite(v)||v<0||v>1000))throw Error('Enter a center with X and Y from 0 to 1000.');
 const source=validateVectorGraphic(saved),offset=current.paths.length;
 if(offset+source.paths.length>MAX_VECTOR_PATHS)throw Error(`This drawing would exceed the ${MAX_VECTOR_PATHS}-path limit.`);
 if((current.groups?.length??0)+(source.groups?.length??0)>20)throw Error('This drawing would exceed the 20-group limit.');
 const origin=savedDrawingCenter(source);
 const moved=source.paths.map((_,i)=>{
  const result=transformVectorPath(source,i,{kind:'translate',x:center.x-origin.x,y:center.y-origin.y});
  if(!result.ok)throw Error(result.message);
  return result.graphic.paths[i];
 });
 const ids=new Set(current.paths.flatMap(path=>path.pathId?[path.pathId]:[])),idsBySource=new Map<string,string>();
 const groupIds=new Set(current.groups?.map(group=>group.id));
 function allocate(existing:Set<string>,prefix:string){
  let index=1;
  while(existing.has(prefix+index))index++;
  const id=prefix+index;existing.add(id);return id;
 }
 const additional=moved.map(path=>{
  if(!path.pathId)return path;
  const pathId=allocate(ids,'placed-path-');idsBySource.set(path.pathId,pathId);
  return {...path,pathId};
 });
 const groups=[...(current.groups??[]),...(source.groups??[]).map(group=>({
  ...group,id:allocate(groupIds,'placed-group-'),members:group.members.map(id=>idsBySource.get(id)!),
 }))];
 const clips=[...(current.clips??[]),...(source.clips??[]).map(clip=>({...clip,target:clip.target+offset,source:clip.source+offset}))];
 const next={...current,paths:[...current.paths,...additional],...(groups.length?{groups}:{}),...(clips.length?{clips}:{})};
 validateVectorGraphic(next);
 const visible=additional.findIndex(path=>vectorPathEditable(path)&&visibleVectorPaint(path));
 const editable=visible>=0?visible:additional.findIndex(vectorPathEditable);
 return {graphic:next,index:offset+Math.max(0,editable),count:additional.length};
}

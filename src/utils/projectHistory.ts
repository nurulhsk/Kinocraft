import type { VideoProject } from '../types/studio';
export interface ProjectHistory { projects: VideoProject[]; past: VideoProject[]; future: VideoProject[] }
export type ProjectAction =
 | {type:'replace'; update: VideoProject[] | ((previous:VideoProject[])=>VideoProject[])}
 | {type:'reset'}
 | {type:'rename'; id:string; name:string}
 | {type:'edit'; id:string; update:(project:VideoProject)=>VideoProject; record:boolean}
 | {type:'undo'|'redo'; id:string};
const LIMIT=25;
export function createProjectHistory(projects:VideoProject[]):ProjectHistory {return {projects,past:[],future:[]};}
export function undoTarget(state:ProjectHistory,id:string):VideoProject|undefined {for(let i=state.past.length-1;i>=0;i--)if(state.past[i].id===id)return state.past[i];}
export function redoTarget(state:ProjectHistory,id:string):VideoProject|undefined {return state.future.find(p=>p.id===id);}
function removeAt<T>(items:T[],i:number):T[]{return items.filter((_,index)=>index!==i);}
/** Project histories remain isolated, with a global 25-entry cap per stack. */
export function projectHistoryReducer(state:ProjectHistory,action:ProjectAction):ProjectHistory {
 if(action.type==='reset')return {...state,past:[],future:[]};
 if(action.type==='replace') {
  const projects=typeof action.update==='function'?action.update(state.projects):action.update;
  const keep=(p:VideoProject)=>projects.some(next=>next.id===p.id);
  return {projects,past:state.past.filter(keep),future:state.future.filter(keep)};
 }
 const current=state.projects.find(p=>p.id===action.id);
 if(!current)return state;
 const replace=(project:VideoProject)=>state.projects.map(p=>p.id===action.id?project:p);
 if(action.type==='rename'){
  if(current.name===action.name)return state;
  const rename=(p:VideoProject)=>p.id===current.id?{...p,name:action.name}:p;
  return {projects:replace({...current,name:action.name,updatedAt:'Just now'}),past:state.past.map(rename),future:state.future.map(rename)};
 }
 if(action.type==='edit') {
  const updated=action.update(current);
  if(updated===current)return state;
  return {projects:replace({...updated,id:current.id,updatedAt:'Just now'}),past:action.record?[...state.past,current].slice(-LIMIT):state.past,future:state.future.filter(p=>p.id!==current.id)};
 }
 if(action.type==='undo') {
  const previous=undoTarget(state,current.id);
  if(!previous)return state;
  return {projects:replace(previous),past:removeAt(state.past,state.past.lastIndexOf(previous)),future:[current,...state.future].slice(0,LIMIT)};
 }
 const next=redoTarget(state,current.id);
 if(!next)return state;
 return {projects:replace(next),past:[...state.past,current].slice(-LIMIT),future:removeAt(state.future,state.future.indexOf(next))};
}

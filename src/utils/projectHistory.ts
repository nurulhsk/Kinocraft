import type { VideoProject } from '../types/studio';
export interface ProjectHistory { projects: VideoProject[]; past: VideoProject[]; future: VideoProject[] }
export type ProjectAction =
 | {type:'replace'; update: VideoProject[] | ((previous:VideoProject[])=>VideoProject[])}
 | {type:'reset'}
 | {type:'edit'; id:string; update:(project:VideoProject)=>VideoProject; record:boolean}
 | {type:'undo'|'redo'; id:string};
export function createProjectHistory(projects:VideoProject[]):ProjectHistory {return {projects,past:[],future:[]};}
/** One atomic state transition; no nested React setters or external effects. */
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
 if(action.type==='edit') {
  const updated=action.update(current);
  if(updated===current)return state;
  return {projects:replace({...updated,id:current.id,updatedAt:'Just now'}),past:action.record?[...state.past.filter(p=>p.id===current.id).slice(-24),current]:state.past,future:action.record?[]:state.future};
 }
 if(action.type==='undo') {
  const previous=state.past.at(-1);
  if(!previous||previous.id!==current.id)return state;
  return {projects:replace(previous),past:state.past.slice(0,-1),future:[current,...state.future.filter(p=>p.id===current.id).slice(0,24)]};
 }
 const next=state.future[0];
 if(!next||next.id!==current.id)return state;
 return {projects:replace(next),past:[...state.past.filter(p=>p.id===current.id).slice(-24),current],future:state.future.slice(1)};
}

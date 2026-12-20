export type VectorSelection={path:number|null;node:number|null;contour?:number};
export type VectorSnapshot<T>={graphic:T;selection:VectorSelection};
export type VectorEditState<T>={
 past:VectorSnapshot<T>[];now:VectorSnapshot<T>;future:VectorSnapshot<T>[];limit:number;
 pending?:{token:string;before:VectorSnapshot<T>};
};
export type VectorEdit<T>=
 | {type:'reset';snapshot:VectorSnapshot<T>}
 | {type:'select';selection:Partial<VectorSelection>}
 | {type:'replace';snapshot:VectorSnapshot<T>}
 | {type:'update';apply:(previous:VectorSnapshot<T>)=>VectorSnapshot<T>;token?:string}
 | {type:'begin';token:string}
 | {type:'preview';token:string;snapshot:VectorSnapshot<T>}
 | {type:'commit'|'cancel';token:string}
 | {type:'undo'|'redo'};

export function createVectorHistory<T>(snapshot:VectorSnapshot<T>,limit=60):VectorEditState<T>{
 return {past:[],now:snapshot,future:[],limit:Number.isInteger(limit)?Math.min(100,Math.max(1,limit)):60};
}
// Snapshots are plain serializable vector data. No more than two compared at once;
// callers must pass immutable snapshots and may avoid preview dispatch if unchanged.
const sameDrawing=<T,>(a:T,b:T)=>a===b||JSON.stringify(a)===JSON.stringify(b);
const append=<T,>(list:T[],value:T,limit:number)=>[...list,value].slice(-limit);
export function vectorHistoryReducer<T>(state:VectorEditState<T>,action:VectorEdit<T>):VectorEditState<T>{
 switch(action.type){
  case 'reset':return createVectorHistory(action.snapshot,state.limit);
  case 'select':return {...state,now:{...state.now,selection:{...state.now.selection,...action.selection}}};
  case 'begin':return state.pending||!action.token?state:{...state,pending:{token:action.token,before:state.now}};
  case 'preview':return state.pending?.token===action.token?{...state,now:action.snapshot}:state;
  case 'cancel':return state.pending?.token===action.token?{...state,now:state.pending.before,pending:undefined}:state;
  case 'commit':{
   if(state.pending?.token!==action.token)return state;
   return vectorHistoryReducer({...state,now:state.pending.before,pending:undefined},{type:'replace',snapshot:state.now});
  }
  case 'update':{
   if(state.pending&&action.token!==state.pending.token||!state.pending&&action.token!==undefined)return state;
   const snapshot=action.apply(state.now);
   return state.pending?{...state,now:snapshot}:vectorHistoryReducer(state,{type:'replace',snapshot});
  }
  case 'replace':{
   if(state.pending)return state;
   if(sameDrawing(state.now.graphic,action.snapshot.graphic))return {...state,now:action.snapshot};
   return {...state,now:action.snapshot,past:append(state.past,state.now,state.limit),future:[]};
  }
  case 'undo':{
   // Rather than confusing a half-edited draft with a committed edit, first undo cancels it.
   if(state.pending)return {...state,now:state.pending.before,pending:undefined};
   const target=state.past.at(-1);
   if(!target)return state;
   return {...state,now:target,past:state.past.slice(0,-1),future:append(state.future,state.now,state.limit)};
  }
  case 'redo':{
   const target=state.future.at(-1);
   if(state.pending||!target)return state;
   return {...state,now:target,future:state.future.slice(0,-1),past:append(state.past,state.now,state.limit)};
  }
 }
}

export type VectorHistoryKey={key:string;ctrlKey:boolean;metaKey:boolean;shiftKey:boolean;altKey:boolean;isComposing:boolean};
export type HistoryKeyDecision='undo'|'redo'|'cancel'|'block-outer'|'ignore';
/** Call only while editor owns the event. Native text entry takes priority; keep it from project shortcuts. */
export function vectorHistoryKey(event:VectorHistoryKey,editingText:boolean,pending:boolean):HistoryKeyDecision{
 if(event.isComposing)return 'ignore';
 const key=event.key.toLowerCase();
 if(key==='escape')return pending?'cancel':'ignore';
 if(event.altKey||(!event.ctrlKey&&!event.metaKey))return 'ignore';
 if(key==='z'||(key==='y'&&!event.shiftKey)){
  if(editingText)return 'block-outer';
  return key==='y'||event.shiftKey?'redo':'undo';
 }
 return 'ignore';
}

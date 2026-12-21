import {useReducer,type KeyboardEvent} from 'react';
import {createVectorHistory,vectorHistoryReducer,vectorHistoryKey,type VectorSnapshot} from '../utils/vectorHistory';

const isTextEntry=(target:EventTarget|null):boolean=>{
 if(!(target instanceof Element))return false;
 const input=target.closest('input');
 if(input instanceof HTMLInputElement)return !['button','checkbox','color','file','radio','range','reset','submit','image','hidden'].includes(input.type);
 return !!target.closest('textarea,[contenteditable]:not([contenteditable=false])');
};

export function useVectorHistory<T>(initial:VectorSnapshot<T>,limit=60,onCancelGesture?:(token:string)=>void){
 const [state,dispatch]=useReducer(vectorHistoryReducer<T>,initial,s=>createVectorHistory(s,limit));
 const onKeyDown=(event:KeyboardEvent<HTMLElement>)=>{
  if(event.defaultPrevented||!event.currentTarget.contains(event.target as Node))return;
  const {key,ctrlKey,metaKey,shiftKey,altKey,nativeEvent}=event;
  const decision=vectorHistoryKey({key,ctrlKey,metaKey,shiftKey,altKey,isComposing:nativeEvent.isComposing},isTextEntry(event.target),!!state.pending);
  if(decision==='ignore')return;
  event.stopPropagation();
  if(decision==='block-outer')return; // retain the input's native undo/redo
  event.preventDefault();
  if(state.pending&&(decision==='cancel'||decision==='undo')){
   onCancelGesture?.(state.pending.token);
   dispatch({type:'cancel',token:state.pending.token});
  }else if(decision==='undo'||decision==='redo')dispatch({type:decision});
 };
 return {state,dispatch,onKeyDown,canUndo:!!state.pending||state.past.length>0,canRedo:!state.pending&&state.future.length>0};
}

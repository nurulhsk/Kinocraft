import {useEffect,useRef,useState} from 'react';
import {vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import {
 emptyVectorRecovery,parseVectorRecovery,recoveryDrawing,recoverySignature,VECTOR_RECOVERY_KEY,writeVectorRecovery,
 type RecoveryRecord,
} from '../utils/vectorForgeRecovery';

const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
const reason=(error:unknown)=>error instanceof Error?error.message:'Local recovery is unavailable in this browser.';
type View={record:RecoveryRecord;pending:boolean;error:string;locked:boolean;status:string};
const first=():View=>({record:emptyVectorRecovery(),pending:false,error:'',locked:false,status:''});
const captureDelay=450;

export function useVectorForgeRecovery(graphic:VectorGraphic|undefined,initial:VectorGraphic|undefined,canCapture=true){
 const [view,setView]=useState<View>(first);
 const snapshot=useRef(first());
 const storageRaw=useRef<string|null>(null);
 const latest=useRef({graphic,canCapture});
 const stopped=useRef(false);
 const skip=useRef<string|undefined>(undefined);
 const initialSignature=useRef<string|undefined>(undefined);
 latest.current={graphic,canCapture};
 function publish(patch:Partial<View>,silent=false){
  snapshot.current={...snapshot.current,...patch};
  if(!silent)setView(snapshot.current);
 }
 function refresh(status=''){
  try{
   const raw=window.localStorage.getItem(VECTOR_RECOVERY_KEY);
   storageRaw.current=raw;
   const record=parseVectorRecovery(raw);
   publish({record,pending:Boolean(record.draft),locked:false,error:'',status});
  }catch(error){publish({record:emptyVectorRecovery(),pending:false,locked:true,error:reason(error),status});}
 }
 function transact(record:RecoveryRecord,silent=false){
  try{storageRaw.current=writeVectorRecovery(window.localStorage,storageRaw.current,record);}
  catch(error){
   if(!silent){
    let actual=storageRaw.current;
    try{actual=window.localStorage.getItem(VECTOR_RECOVERY_KEY);}catch{/* Surface the initial storage error. */}
    if(actual!==storageRaw.current){
     refresh('A newer recovery from another tab was preserved.');
     return false;
    }
   }
   throw error;
  }
  publish({record,error:''},silent);return true;
 }
 function saveLatest(silent=false){
  const old=snapshot.current;
  const work=latest.current;
  if(stopped.current||old.locked||old.pending||!old.record.enabled||!work.canCapture)return;
  let copy:VectorGraphic|undefined,signature='';
  try{
   if(work.graphic){copy=recoveryDrawing(work.graphic);signature=JSON.stringify(copy);}
  }catch{return;} // An unfinished/invalid path does not erase the last complete drawing.
  if(signature===skip.current)return;
  skip.current=undefined;
  try{
   if(signature===initialSignature.current||!copy){
    if(old.record.draft)transact(emptyVectorRecovery(true),silent);
    return;
   }
   if(old.record.draft&&signature===JSON.stringify(old.record.draft.graphic))return;
   transact({version:1,enabled:true,draft:{capturedAt:Date.now(),graphic:copy}},silent);
  }catch(error){
   if(!silent&&old.error!==reason(error))publish({error:reason(error),status:''});
  }
 }
 useEffect(()=>{
  try{initialSignature.current=recoverySignature(initial);}catch{initialSignature.current='';}
  refresh();
  const handleStorage=(event:StorageEvent)=>{
   if(event.key===VECTOR_RECOVERY_KEY||event.key===null)refresh('Local recovery changed in another tab; review it before continuing.');
  };
  const pagehide=()=>saveLatest(true);
  window.addEventListener('storage',handleStorage);
  window.addEventListener('pagehide',pagehide);
  return()=>{
   window.removeEventListener('storage',handleStorage);
   window.removeEventListener('pagehide',pagehide);
   saveLatest(true);
  };
 },[]);
 useEffect(()=>{
  if(view.locked||view.pending||!view.record.enabled||!canCapture)return;
  const timer=window.setTimeout(()=>saveLatest(),captureDelay);
  return()=>window.clearTimeout(timer);
 },[graphic,canCapture,view.locked,view.pending,view.record.enabled]);

 const setSkipped=()=>{try{skip.current=recoverySignature(latest.current.graphic);}catch{skip.current='';}};
 return {view,
  enable(){
   try{if(transact(emptyVectorRecovery(true))){skip.current=undefined;publish({status:'Recovery is on for editable vector geometry only.'});saveLatest();}}
   catch(error){publish({error:reason(error)});}
  },
  disable(){
   try{if(transact(emptyVectorRecovery()))publish({pending:false,status:'Recovery turned off and its stored drawing discarded.'});}
   catch(error){publish({error:reason(error)});}
  },
  discard(){
   try{if(transact(emptyVectorRecovery(snapshot.current.record.enabled))){
    setSkipped();publish({pending:false,locked:false,status:'Stored recovery discarded. The current drawing is unchanged.'});
   }}catch(error){publish({error:reason(error)});}
  },
  restore(open:(saved:VectorGraphic)=>void){
   const old=snapshot.current;
   if(!old.pending||!old.record.draft)return;
   try{
    if(window.localStorage.getItem(VECTOR_RECOVERY_KEY)!==storageRaw.current){refresh('Local recovery changed. Review the new drawing before restoring.');return;}
    open(recoveryDrawing(old.record.draft.graphic));skip.current=undefined;
    publish({pending:false,status:'Recovered an editable draft. Add it to the scene when ready.'});
   }catch(error){publish({error:reason(error)});}
  },
  applied(){
   // A pending recovery from a previous/editor session belongs to the user; do not clear it.
   if(stopped.current)return;
   stopped.current=true;
   const old=snapshot.current;
   if(old.pending||!old.record.enabled||!old.record.draft||old.locked)return;
   try{transact(emptyVectorRecovery(true),true);}catch{/* Project application already succeeded; another tab's record is not overwritten. */}
  },
 };
}

export function VectorForgeRecoveryPanel({recovery,onRestore,disabled=false}:{
 recovery:ReturnType<typeof useVectorForgeRecovery>;onRestore:(graphic:VectorGraphic)=>void;disabled?:boolean;
}){
 const {view}=recovery;
 return <section aria-label="Drawing recovery" className="space-y-2 border-t border-white/15 pt-3">
  <p className="text-xs text-white/70">Optional browser-local recovery for one uncommitted drawing. Only vector geometry and paint are kept, not prompts, imported text or private names.</p>
  {!view.record.enabled&&!view.locked&&<button type="button" className={button} disabled={disabled} onClick={recovery.enable}>Enable drawing recovery</button>}
  {view.record.enabled&&!view.pending&&<button type="button" className={button} disabled={disabled} onClick={recovery.disable}>Turn off recovery and discard draft</button>}
  {view.pending&&view.record.draft&&<div className="space-y-2 rounded border border-white/15 p-2">
   <img src={vectorDataUrl(view.record.draft.graphic)} className="max-h-20 max-w-full bg-white/40 object-contain" alt="Saved recovery drawing preview"/>
   <p className="text-xs">Uncommitted recovery found. Restoring opens a new editor draft, not a project layer.</p>
   <button type="button" className={button} disabled={disabled} onClick={()=>recovery.restore(onRestore)}>Restore recovery draft</button>
   <button type="button" className={button} disabled={disabled} onClick={recovery.discard}>Discard recovery draft</button>
  </div>}
  {view.locked&&<button type="button" className={button} disabled={disabled} onClick={recovery.discard}>Discard unreadable recovery data</button>}
  {view.error&&<p role="alert" className="text-xs text-red-300">{view.error}</p>}
  {view.status&&<p role="status" className="text-xs text-white/80">{view.status}</p>}
 </section>;
}

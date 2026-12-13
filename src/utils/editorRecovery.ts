import type {VideoProject,AspectRatio} from '../types/studio';
export type RecoverySession={id:string;token:string;project:VideoProject;payload:unknown;settings:{width:number;height:number;frames:number;fps:24|30|60;format:'mp4'|'webm';audio:boolean;recoverable:true};created:number;ratio:AspectRatio};
const open=()=>new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('kinocraft-export-recovery',1);r.onupgradeneeded=()=>r.result.createObjectStore('sessions');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
async function transaction<T>(mode:IDBTransactionMode,action:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{const db=await open();try{return await new Promise<T>((resolve,reject)=>{const tx=db.transaction('sessions',mode);const r=action(tx.objectStore('sessions'));tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
export const readRecovery=()=>transaction<RecoverySession|undefined>('readonly',s=>s.get('current'));
export const saveRecovery=(session:RecoverySession)=>transaction('readwrite',s=>s.put(session,'current'));
export const clearRecovery=()=>transaction('readwrite',s=>s.delete('current'));
export const recoveryToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
// Browser-origin isolation is not protection against same-origin script compromise.
export async function portableAudioSnapshot(project:VideoProject,signal?:AbortSignal):Promise<VideoProject>{
 const copy=structuredClone(project);
 const portable=async(url:string)=>{if(!url.startsWith('blob:'))return url;const r=await fetch(url,{signal});if(!r.ok)throw Error('Recovery audio unavailable');const b=await r.blob();if(b.size>80*1024*1024)throw Error('Recovery audio exceeds 80 MB');return new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(b);});};
 if(copy.voiceover?.audioUrl)copy.voiceover.audioUrl=await portable(copy.voiceover.audioUrl);
 if(copy.backgroundMusic?.customAudioUrl)copy.backgroundMusic.customAudioUrl=await portable(copy.backgroundMusic.customAudioUrl);
 return copy;
}

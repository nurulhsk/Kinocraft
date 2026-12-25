import type {CanvasElement, LibraryAsset} from '../types/studio';
import {vectorUrl} from './vectorDocument';
export interface VaultAudio {id:string; name:string; blob:Blob; createdAt:string; tags:string[]}
export const AUDIO_LIMIT=50*1024*1024;
export const vaultMatches=(name:string,tags:string[],query:string)=>query.toLowerCase().trim().split(/\s+/).every(t=>`${name} ${tags.join(' ')}`.toLowerCase().includes(t));
export function layerToAsset(layer:CanvasElement,name:string):LibraryAsset{
 // Provenance is not part of the reusable layer: a rescued layer's
 // manualRescuedFrom stamp (or agent/manual marks) in the template
 // made every vault copy go home to the lost line instead of
 // staying in the scene she placed it in (probe).
 const {id,x,y,zIndex,locked,hidden,layerLink,manualEdit,manualAdded,manualRescuedFrom,manualOrigin,manualFields,agentEdited,...template}=structuredClone(layer);
 if(template.imageUrl?.startsWith('blob:'))throw Error('Use the original image import to save temporary media.');
 return {id:'vault-'+crypto.randomUUID(),name:name.trim()||layer.label,category:'Visuals',industry:'Imported',tags:['saved layer',layer.type],description:'Reusable editable layer with styling and motion',isCustom:true,importedAt:new Date().toISOString(),thumbnailUrl:template.vectorForge?vectorUrl(template.vectorForge):template.imageUrl,elementTemplate:template};
}
export function validateAudio(file:Pick<File,'name'|'size'>){if(!/\.(mp3|wav|m4a|aac|ogg|flac|webm)$/i.test(file.name))throw Error('Unsupported audio format');if(!file.size||file.size>AUDIO_LIMIT)throw Error('Audio must be between 1 byte and 50 MB');}
async function dbOp<T>(mode:IDBTransactionMode,run:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await new Promise<IDBDatabase>((res,rej)=>{const r=indexedDB.open('kinocraft_assetvault_audio',1);r.onupgradeneeded=()=>r.result.createObjectStore('audio',{keyPath:'id'});let blocked=false;r.onsuccess=()=>{if(blocked){r.result.close();return;}r.result.onversionchange=()=>r.result.close();res(r.result);};r.onerror=()=>rej(r.error);r.onblocked=()=>{blocked=true;rej(Error('Audio library blocked by another tab'));};});
 try{return await new Promise<T>((res,rej)=>{const tx=db.transaction('audio',mode);const r=run(tx.objectStore('audio'));tx.oncomplete=()=>res(r.result);tx.onabort=()=>rej(tx.error??Error('Audio storage aborted'));tx.onerror=()=>rej(tx.error??Error('Audio storage failed'));});}finally{db.close();}
}
export const listVaultAudio=()=>dbOp<VaultAudio[]>('readonly',s=>s.getAll());
export const putVaultAudio=(a:VaultAudio)=>dbOp('readwrite',s=>s.put(a));
export const removeVaultAudio=(id:string)=>dbOp('readwrite',s=>s.delete(id));
export async function importVaultAudio(file:File):Promise<VaultAudio>{validateAudio(file);const url=URL.createObjectURL(file);try{await new Promise<void>((res,rej)=>{const a=new Audio();const timer=setTimeout(()=>finish(false),10000);function finish(ok:boolean){clearTimeout(timer);a.onloadedmetadata=null;a.onerror=null;a.removeAttribute('src');a.load();ok?res():rej(Error('Audio format cannot be decoded by this browser'));}a.preload='metadata';a.onloadedmetadata=()=>finish(Number.isFinite(a.duration)&&a.duration>0);a.onerror=()=>finish(false);a.src=url;});}finally{URL.revokeObjectURL(url);}const record={id:crypto.randomUUID(),name:file.name,blob:file,createdAt:new Date().toISOString(),tags:[]};await putVaultAudio(record);return record;}

/** One-time reset for the new empty, online-first Vault. Existing scene copies remain untouched. */
export async function clearLegacyVaultAudio():Promise<void>{
 await dbOp('readwrite',s=>s.clear());
}

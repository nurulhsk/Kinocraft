import type {VideoProject} from '../types/studio';
import {isCustomCaptionFont,listCaptionFonts,restoreBackupFonts,validateFontFile,type CustomCaptionFont} from './captionFonts';
import {createManagedMediaUrl,discardUnpublishedMediaUrl,protectDraftMedia} from './projectStore';
export const BACKUP_LIMIT=256*1024*1024;
export function references(project:unknown){const media=new Set<string>(),fonts=new Set<CustomCaptionFont['id']>(),remote=new Set<string>();JSON.stringify(project,(_k,v)=>{if(typeof v==='string'){if(v.startsWith('blob:'))media.add(v);if(isCustomCaptionFont(v))fonts.add(v);if(/^https?:\/\//i.test(v))remote.add(v);}return v;});return {media,fonts,remote};}
function encode(bytes:ArrayBuffer){const a=new Uint8Array(bytes);let s='';for(let i=0;i<a.length;i+=16384)s+=String.fromCharCode(...a.subarray(i,i+16384));return btoa(s);}
function decode(s:unknown){if(typeof s!=='string'||s.length>BACKUP_LIMIT)throw Error('Invalid backup data');return Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;}
export function validateBackupProject(p:any):asserts p is VideoProject {if(!p||typeof p.id!=='string'||typeof p.name!=='string'||typeof p.category!=='string'||!['9:16','16:9','1:1','4:5'].includes(p.aspectRatio)||!Array.isArray(p.scenes)||!p.scenes.length||!p.scenes.every((s:any)=>s&&typeof s.id==='string'&&typeof s.title==='string'&&typeof s.caption==='string'&&Number.isFinite(s.duration)&&s.duration>0&&Array.isArray(s.elements)&&s.elements.every((e:any)=>e&&typeof e.id==='string'&&typeof e.type==='string'&&['x','y','width','height','opacity','fontSize','delay','zIndex'].every(k=>Number.isFinite(e[k])))))throw Error('Invalid project structure in backup');}
/** Preserve the v1 JSON format, but assemble separate Blob parts rather than one
 * giant base64 manifest string. Only one media/font record is encoded at a time. */
export async function buildProjectBackup(project:VideoProject){
 const snapshot=structuredClone(project);validateBackupProject(snapshot);
 const release=protectDraftMedia(()=>snapshot);
 try{
  const refs=references(snapshot);
  const parts:Blob[]=[];
  let total=0,encodedTotal=0;
  const append=(text:string)=>{const part=new Blob([text]);encodedTotal+=part.size;if(encodedTotal>BACKUP_LIMIT)throw Error('Backup exceeds 256 MB');parts.push(part);};
  const reserve=(bytes:number)=>{total+=bytes;if(total>BACKUP_LIMIT*.65)throw Error('Project media and fonts exceed portable backup size limit');};
  append('{"format":"kinocraft-project","version":1,"project":');
  append(JSON.stringify(snapshot));append(',"media":[');
  let first=true;
  for(const key of refs.media){
   let blob:Blob;
   try{const r=await fetch(key);if(!r.ok)throw Error();blob=await r.blob();}catch{throw Error('A project media file is missing. Reattach it before creating a complete backup.');}
   reserve(blob.size);
   if(!first)append(',');first=false;
   append(JSON.stringify({key,type:blob.type,data:encode(await blob.arrayBuffer())}));
  }
  append('],"fonts":[');first=true;
  const library=refs.fonts.size?await listCaptionFonts():[];
  for(const id of refs.fonts){
   const f=library.find(x=>x.id===id);if(!f)throw Error('A required custom font is missing. Restore it before backup.');
   reserve(f.bytes.byteLength);
   if(!first)append(',');first=false;
   append(JSON.stringify({...f,bytes:encode(f.bytes)}));
  }
  append(']}');
  return {blob:new Blob(parts,{type:'application/json'}),remoteCount:refs.remote.size};
 }finally{release();}
}
export async function restoreProjectBackup(file:File):Promise<VideoProject>{if(file.size>BACKUP_LIMIT)throw Error('Backup exceeds 256 MB');const b=JSON.parse(await file.text());if(b?.format!=='kinocraft-project'||b.version!==1||!Array.isArray(b.media)||!Array.isArray(b.fonts))throw Error('Unsupported Kinocraft backup');validateBackupProject(b.project);const refs=references(b.project);const media=new Map<string,Blob>();for(const m of b.media){if(!refs.media.has(m.key)||media.has(m.key)||typeof m.type!=='string')throw Error('Invalid media manifest');media.set(m.key,new Blob([decode(m.data)],{type:m.type}));}if(media.size!==refs.media.size)throw Error('Backup is missing media');const fonts:CustomCaptionFont[]=[];const seen=new Set<string>();for(const f of b.fonts){if(!refs.fonts.has(f.id)||seen.has(f.id)||typeof f.name!=='string'||typeof f.filename!=='string')throw Error('Invalid font manifest');const bytes=decode(f.bytes);validateFontFile(f.filename,bytes);seen.add(f.id);fonts.push({id:f.id,name:f.name,filename:f.filename,bytes,archived:!!f.archived});}if(seen.size!==refs.fonts.size)throw Error('Backup is missing fonts');await restoreBackupFonts(fonts);const urls=new Map<string,string>();try{for(const [key,blob] of media)urls.set(key,createManagedMediaUrl(blob));const project=JSON.parse(JSON.stringify(b.project),(_k,v)=>typeof v==='string'?urls.get(v)??v:v) as VideoProject;return {...project,id:crypto.randomUUID(),name:project.name+' (Restored)',updatedAt:'Just now'};}catch(e){for(const url of urls.values())discardUnpublishedMediaUrl(url);throw e;}}

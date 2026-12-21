import {createKinoVectorDocument,KINOVECTOR_MAX_BYTES} from './vectorForgeDocument';
import {validateVectorGraphic,type VectorGraphic} from './vectorForge';

export const VECTOR_GRAPHIC_LIBRARY_KEY='kinocraft.vectorForgeLibrary.v1';
export const MAX_VECTOR_LIBRARY_ITEMS=24;
export const MAX_VECTOR_CATEGORY_CHARS=48;
const MAX_DOCUMENT_CHARS=1_000_000;
type StorageAdapter=Pick<Storage,'getItem'|'setItem'>;

export type SavedVectorGraphic={id:string;graphic:VectorGraphic;createdAt:number;updatedAt:number;category?:string};
type VectorLibraryDocument={version:1;items:SavedVectorGraphic[]};

function record(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid vector library entry.');
  return value as Record<string,unknown>;
}

function timestamp(value:unknown):number{
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>8.64e15)throw Error('Invalid vector library timestamp.');
  return value;
}

function validatedCategory(input:unknown):string|undefined{
  if(input===undefined)return;
  if(typeof input!=='string'||/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(input))throw Error('Enter a plain, single-line category.');
  const category=input.normalize('NFC').trim().replace(/\s+/gu,' ');
  if(category.length>MAX_VECTOR_CATEGORY_CHARS)throw Error('Keep the category to '+MAX_VECTOR_CATEGORY_CHARS+' characters.');
  return category||undefined;
}
const categoryKey=(text:string)=>text.normalize('NFKC').toLowerCase();
export function vectorLibraryCategoryId(category:string|undefined):string{
  return category?'topic:'+categoryKey(category):'uncategorized';
}
export function listVectorLibraryCategories(items:readonly SavedVectorGraphic[]){
  const list=new Map<string,string>();
  for(const item of items){
    if(!item.category)continue;
    const id=vectorLibraryCategoryId(item.category);
    if(!list.has(id))list.set(id,item.category);
  }
  return [...list].sort((a,b)=>a[1].localeCompare(b[1])).map(([id,label])=>({id,label}));
}

function readDocument(storage:StorageAdapter):VectorLibraryDocument{
  const raw=storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY);
  if(raw===null)return {version:1,items:[]};
  if(raw.length>MAX_DOCUMENT_CHARS)throw Error('The saved drawings exceed the local library limit.');
  try{
    const doc=record(JSON.parse(raw));
    if(doc.version!==1||!Array.isArray(doc.items)||doc.items.length>MAX_VECTOR_LIBRARY_ITEMS)throw Error('Invalid vector library version or length.');
    const ids=new Set<string>();
    const items=doc.items.map(value=>{
      const item=record(value);
      if(typeof item.id!=='string'||!/^[a-z0-9-]{1,80}$/i.test(item.id)||ids.has(item.id))throw Error('Invalid or duplicate saved drawing ID.');
      ids.add(item.id);
      const createdAt=timestamp(item.createdAt),updatedAt=timestamp(item.updatedAt);
      if(updatedAt<createdAt)throw Error('Invalid vector library dates.');
      const category=validatedCategory(item.category);
      return {id:item.id,createdAt,updatedAt,graphic:validateVectorGraphic(item.graphic),...(category?{category}:{})};
    });
    return {version:1,items};
  }catch{
    // Never replace unreadable existing data on the next Save, Rename, or Remove.
    throw Error('Saved drawings could not be loaded safely. Existing data was left unchanged.');
  }
}

function writeDocument(storage:StorageAdapter,doc:VectorLibraryDocument){
  const raw=JSON.stringify(doc);
  if(raw.length>MAX_DOCUMENT_CHARS)throw Error('The local drawing library is full. Remove a saved drawing before adding another.');
  try{storage.setItem(VECTOR_GRAPHIC_LIBRARY_KEY,raw);}
  catch{throw Error('Could not save the local drawing library. Existing drawings were left unchanged.');}
}

export function listSavedVectorGraphics(storage:StorageAdapter):SavedVectorGraphic[]{
  return readDocument(storage).items.sort((a,b)=>b.updatedAt-a.updatedAt||a.id.localeCompare(b.id));
}

/** Normalize both sides without altering the saved title, ordering, or identity. */
export function filterSavedVectorGraphics(items:readonly SavedVectorGraphic[],query:string,category=""):SavedVectorGraphic[]{
  const folded=query.trim().normalize('NFKC').toLowerCase();
  return items.filter(item=>(!category||vectorLibraryCategoryId(item.category)===category)&&
    (!folded||item.graphic.title.normalize('NFKC').toLowerCase().includes(folded)));
}

export function saveVectorGraphic(storage:StorageAdapter,graphic:VectorGraphic,title=graphic.title):SavedVectorGraphic{
  const doc=readDocument(storage);
  if(doc.items.length>=MAX_VECTOR_LIBRARY_ITEMS)throw Error(`You can save up to ${MAX_VECTOR_LIBRARY_ITEMS} drawings in this browser.`);
  const drawing=validateVectorGraphic({...graphic,title});
  const now=Date.now();
  const id=globalThis.crypto?.randomUUID?.()??`drawing-${now}-${Math.random().toString(36).slice(2)}`;
  if(doc.items.some(item=>item.id===id))throw Error('Could not allocate a unique drawing ID. Try again.');
  const item={id,graphic:drawing,createdAt:now,updatedAt:now};
  writeDocument(storage,{version:1,items:[...doc.items,item]});
  return item;
}

/** Replace the saved artwork only after the caller confirmed both revisions. */
export function updateSavedVectorGraphic(storage:StorageAdapter,expected:SavedVectorGraphic,draft:VectorGraphic):void{
  const doc=readDocument(storage);
  const saved=doc.items.find(item=>item.id===expected.id);
  if(!saved)throw Error('This saved drawing is no longer available.');
  // Compare normalized content and category as well as dates: two operations
  // can share a timestamp, and filing a drawing deliberately doesn't change it.
  if(JSON.stringify(saved)!==JSON.stringify(expected))throw Error('The saved copy changed. Cancel and review it again before updating.');
  const graphic=createKinoVectorDocument({...draft,title:saved.graphic.title}).graphic;
  if(JSON.stringify(graphic)===JSON.stringify(saved.graphic))return;
  const next={...saved,graphic,updatedAt:Math.max(Date.now(),saved.updatedAt)};
  writeDocument(storage,{...doc,items:doc.items.map(item=>item.id===saved.id?next:item)});
}

export function renameSavedVectorGraphic(storage:StorageAdapter,id:string,title:string):void{
  const doc=readDocument(storage);
  const match=doc.items.find(item=>item.id===id);
  if(!match)throw Error('This saved drawing is no longer available.');
  const graphic=validateVectorGraphic({...match.graphic,title});
  const updatedAt=Math.max(Date.now(),match.updatedAt);
  writeDocument(storage,{version:1,items:doc.items.map(item=>item.id===id?{...item,updatedAt,graphic}:item)});
}

export function setSavedVectorCategory(storage:StorageAdapter,id:string,input:string):void{
  const doc=readDocument(storage);
  const item=doc.items.find(candidate=>candidate.id===id);
  if(!item)throw Error('This saved drawing is no longer available.');
  const category=validatedCategory(input);
  const existing=category&&doc.items.find(candidate=>candidate.category&&categoryKey(candidate.category)===categoryKey(category))?.category;
  const label=existing||category;
  if(item.category===label)return;
  const {category:_old,...other}=item;
  const next={...other,...(label?{category:label}:{})};
  writeDocument(storage,{...doc,items:doc.items.map(candidate=>candidate.id===id?next:candidate)});
}

export function removeSavedVectorGraphic(storage:StorageAdapter,id:string):void{
  const doc=readDocument(storage);
  if(!doc.items.some(item=>item.id===id))throw Error('This saved drawing is no longer available.');
  writeDocument(storage,{version:1,items:doc.items.filter(item=>item.id!==id)});
}

export function copySavedVectorGraphic(storage:StorageAdapter,id:string):VectorGraphic{
  const match=readDocument(storage).items.find(item=>item.id===id);
  if(!match)throw Error('This saved drawing is no longer available.');
  // New independently editable graph; no saved entry or project changes on Reopen.
  return validateVectorGraphic(match.graphic);
}

export const VECTOR_LIBRARY_BACKUP_MAX_BYTES=KINOVECTOR_MAX_BYTES;
export const VECTOR_LIBRARY_BACKUP_NAME='vector-forge-library.kinolibrary.json';
type BackupEntry={graphic:VectorGraphic;category?:string};
type Backup={format:'kinocraft.vector-forge-library';version:1;items:BackupEntry[]};
function checkBackupSize(text:string){
  if(text.length>VECTOR_LIBRARY_BACKUP_MAX_BYTES||new TextEncoder().encode(text).byteLength>VECTOR_LIBRARY_BACKUP_MAX_BYTES)
    throw Error('Saved drawing library backups must be 1 MiB or smaller.');
}
function backupEntry(value:unknown):BackupEntry{
  const entry=record(value);
  if(Object.keys(entry).some(key=>key!=='category'&&key!=='graphic'))throw Error('Unexpected field in saved drawing backup.');
  const checked=validatedCategory(entry.category);
  const graphic=createKinoVectorDocument(entry.graphic as VectorGraphic).graphic;
  return {graphic,...(checked?{category:checked}:{})};
}
function parseBackup(text:string):Backup{
  checkBackupSize(text);
  let raw:unknown;
  try{raw=JSON.parse(text);}catch{throw Error('Choose a valid Vector Forge library backup.');}
  const backup=record(raw);
  if(backup.format!=='kinocraft.vector-forge-library'||backup.version!==1||
    Object.keys(backup).some(key=>key!=='format'&&key!=='version'&&key!=='items')||
    !Array.isArray(backup.items)||backup.items.length<1||backup.items.length>MAX_VECTOR_LIBRARY_ITEMS)
    throw Error('This file is not a supported Vector Forge library backup.');
  return {format:'kinocraft.vector-forge-library',version:1,items:backup.items.map(backupEntry)};
}
export function createVectorLibraryBackup(storage:StorageAdapter):string{
  const originals=listSavedVectorGraphics(storage);
  if(!originals.length)throw Error('Save at least one drawing before creating a backup.');
  const backup:Backup={format:'kinocraft.vector-forge-library',version:1,items:originals.map(({graphic,category})=>backupEntry({graphic,category}))};
  const text=JSON.stringify(backup);checkBackupSize(text);return text;
}
function planLibraryRestore(local:VectorLibraryDocument,backup:Backup){
  const seen=new Set(local.items.map(item=>JSON.stringify(createKinoVectorDocument(item.graphic).graphic)));
  const added:BackupEntry[]=[];
  for(const item of backup.items){
    const key=JSON.stringify(item.graphic);
    if(seen.has(key))continue;
    seen.add(key);added.push(item);
  }
  return {added,available:MAX_VECTOR_LIBRARY_ITEMS-local.items.length,duplicates:backup.items.length-added.length};
}
export function previewVectorLibraryRestore(storage:StorageAdapter,text:string){
  const {added,available,duplicates}=planLibraryRestore(readDocument(storage),parseBackup(text));
  return {titles:added.map(item=>item.graphic.title),available,duplicates};
}
export function mergeVectorLibraryBackup(storage:StorageAdapter,text:string){
  const local=readDocument(storage),backup=parseBackup(text);
  const {added,available,duplicates}=planLibraryRestore(local,backup);
  if(added.length>available)throw Error('Not enough free spaces to restore this backup. No drawings were added.');
  if(!added.length)return {added:0,duplicates};
  const ids=new Set(local.items.map(item=>item.id));
  const topics=new Map(listVectorLibraryCategories(local.items).map(topic=>[topic.id,topic.label]));
  const now=Date.now();
  const restored=added.map(entry=>{
    let n=1;
    while(ids.has('restore-'+now+'-'+n))n++;
    const id='restore-'+now+'-'+n;ids.add(id);
    const topic=entry.category&&vectorLibraryCategoryId(entry.category);
    const category=topic?(topics.get(topic)??entry.category):undefined;
    if(topic&&category)topics.set(topic,category);
    return {id,graphic:entry.graphic,createdAt:now,updatedAt:now,...(category?{category}:{})};
  });
  writeDocument(storage,{version:1,items:[...local.items,...restored]});
  return {added:restored.length,duplicates};
}

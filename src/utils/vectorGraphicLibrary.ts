import {validateVectorGraphic,type VectorGraphic} from './vectorForge';

export const VECTOR_GRAPHIC_LIBRARY_KEY='kinocraft.vectorForgeLibrary.v1';
export const MAX_VECTOR_LIBRARY_ITEMS=24;
const MAX_DOCUMENT_CHARS=1_000_000;
type StorageAdapter=Pick<Storage,'getItem'|'setItem'>;

export type SavedVectorGraphic={id:string;graphic:VectorGraphic;createdAt:number;updatedAt:number};
type VectorLibraryDocument={version:1;items:SavedVectorGraphic[]};

function record(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid vector library entry.');
  return value as Record<string,unknown>;
}

function timestamp(value:unknown):number{
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>8.64e15)throw Error('Invalid vector library timestamp.');
  return value;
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
      return {id:item.id,createdAt,updatedAt,graphic:validateVectorGraphic(item.graphic)};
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
export function filterSavedVectorGraphics(items:readonly SavedVectorGraphic[],query:string):SavedVectorGraphic[]{
  const folded=query.trim().normalize('NFKC').toLowerCase();
  return items.filter(item=>!folded||item.graphic.title.normalize('NFKC').toLowerCase().includes(folded));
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

export function renameSavedVectorGraphic(storage:StorageAdapter,id:string,title:string):void{
  const doc=readDocument(storage);
  const match=doc.items.find(item=>item.id===id);
  if(!match)throw Error('This saved drawing is no longer available.');
  const graphic=validateVectorGraphic({...match.graphic,title});
  const updatedAt=Math.max(Date.now(),match.updatedAt);
  writeDocument(storage,{version:1,items:doc.items.map(item=>item.id===id?{...item,updatedAt,graphic}:item)});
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

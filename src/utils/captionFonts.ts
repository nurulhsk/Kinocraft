/** Local caption font library. Removed fonts are archived to preserve saved projects. */
export type CustomCaptionFont = { id: `custom-${string}`; name: string; filename: string; bytes: ArrayBuffer; archived?: boolean };
export const FONT_LIMIT = 20 * 1024 * 1024;
export function isCustomCaptionFont(id: unknown): id is CustomCaptionFont['id'] {
  return typeof id === 'string' && /^custom-[a-f0-9-]{36}$/.test(id);
}
export function customFontCss(id: CustomCaptionFont['id']): string { return `"Kinocraft-${id}", system-ui, sans-serif`; }
export function validateFontFile(name: string, bytes: ArrayBuffer): void {
  if (!/\.(ttf|otf|woff2?)$/i.test(name)) throw new Error('Choose a TTF, OTF, WOFF or WOFF2 font.');
  if (bytes.byteLength < 12 || bytes.byteLength > FONT_LIMIT) throw new Error('Font must be between 12 bytes and 20 MB.');
  const magic = new DataView(bytes).getUint32(0);
  if (![0x00010000,0x4f54544f,0x774f4646,0x774f4632,0x74727565].includes(magic)) throw new Error('This file is not a supported font.');
}
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('kinocraft-caption-fonts',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('fonts',{keyPath:'id'});
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(new Error('Font storage is blocked by another tab.'));
  });
}
async function operation<T>(mode: IDBTransactionMode, run:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  const db=await openDb();
  try {return await new Promise<T>((resolve,reject)=>{const tx=db.transaction('fonts',mode);const req=run(tx.objectStore('fonts'));tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error??new Error('Font storage transaction aborted'));tx.onerror=()=>reject(tx.error??new Error('Font storage failed'));});}finally{db.close();}
}
export const listCaptionFonts=()=>operation<CustomCaptionFont[]>('readonly',s=>s.getAll());
const loaded=new Map<string,FontFace>();
const pending=new Map<string,Promise<void>>();
async function loadFace(font:CustomCaptionFont):Promise<void>{
  if(loaded.has(font.id))return;
  const existing=pending.get(font.id); if(existing)return existing;
  const task=(async()=>{const face=await new FontFace(`Kinocraft-${font.id}`,font.bytes).load();document.fonts.add(face);loaded.set(font.id,face);})();
  pending.set(font.id,task);try{await task;}finally{pending.delete(font.id);}
}
export async function restoreCaptionFonts():Promise<void>{
  const fonts=await listCaptionFonts(); await Promise.allSettled(fonts.map(loadFace));
}
export async function requireCaptionFont(id:unknown):Promise<void>{
  if(!isCustomCaptionFont(id)||loaded.has(id))return;
  const font=await operation<CustomCaptionFont|undefined>('readonly',s=>s.get(id));
  if(!font)throw new Error('A custom caption font is missing. Restore it in My Fonts or choose another font before exporting.');
  await loadFace(font);
}
export async function importCaptionFont(file:File):Promise<CustomCaptionFont>{
  if(file.size>FONT_LIMIT)throw new Error('Maximum font size is 20 MB.');
  const bytes=await file.arrayBuffer();validateFontFile(file.name,bytes);
  const font:CustomCaptionFont={id:`custom-${crypto.randomUUID()}`,name:file.name.replace(/\.[^.]+$/,'').slice(0,100),filename:file.name,bytes};
  await loadFace(font);
  try{await operation('readwrite',s=>s.add(font));}catch(error){const face=loaded.get(font.id);if(face)document.fonts.delete(face);loaded.delete(font.id);throw error;}
  return font;
}
export async function archiveCaptionFont(id:CustomCaptionFont['id'],archived:boolean):Promise<void>{
  const db=await openDb();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('fonts','readwrite');const store=tx.objectStore('fonts');const req=store.get(id);req.onsuccess=()=>{if(!req.result){tx.abort();return;}store.put({...req.result,archived});};tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??new Error('Font not found'));tx.onerror=()=>reject(tx.error);});}finally{db.close();}
}

/** Restore required fonts without overwriting any existing font identity. */
export async function restoreBackupFonts(fonts:CustomCaptionFont[]):Promise<void>{
 if(!fonts.length)return;
 const db=await openDb();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('fonts','readwrite');const store=tx.objectStore('fonts');let conflict=false;for(const font of fonts){const req=store.get(font.id);req.onsuccess=()=>{const old=req.result as CustomCaptionFont|undefined;if(!old){store.add(font);return;}const a=new Uint8Array(old.bytes),b=new Uint8Array(font.bytes);if(a.length!==b.length||a.some((v,i)=>v!==b[i])){conflict=true;tx.abort();}};}tx.oncomplete=()=>resolve();tx.onabort=()=>reject(conflict?Error('A backup font conflicts with an existing font identity. No fonts were overwritten.'):tx.error??Error('Font restore failed'));});}finally{db.close();}await Promise.all(fonts.map(loadFace));
}

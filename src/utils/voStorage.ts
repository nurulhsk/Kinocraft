/**
 * IndexedDB Voiceover Persistence Store
 *
 * Persists user-uploaded voiceover Blobs across page reloads and modal sessions so
 * "Load Your VO" ALWAYS restores the user's real uploaded audio file (even 100MB+
 * long-form voiceovers) instead of failing on expired session `blob:` URLs.
 */

export interface StoredVoRecord {
  id: string;
  name: string;
  mimeType: string;
  blob: Blob;
  durationSec: number;
  transcript: string;
  uploadedAt: number;
}

const VO_DB_NAME = 'kinocraft_voiceover_vault_v1';
const VO_STORE_NAME = 'voiceovers';

function openVoDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(VO_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VO_STORE_NAME)) {
          db.createObjectStore(VO_STORE_NAME, { keyPath: 'id' });
        }
      };
      let blocked=false;
      req.onsuccess = () => {if(blocked){req.result.close();return;}req.result.onversionchange=()=>req.result.close();resolve(req.result);};
      req.onerror = () => resolve(null);
      req.onblocked = () => {blocked=true;resolve(null);};
    } catch {
      resolve(null);
    }
  });
}

// Serialize writes so a transcript edit cannot race the original audio upload.
let writes:Promise<unknown>=Promise.resolve();
function queueWrite(run:()=>Promise<void>):Promise<void>{
 const job=writes.catch(()=>{}).then(run);writes=job;return job;
}
async function writeVoiceover(run:(store:IDBObjectStore)=>void):Promise<void>{
 const db=await openVoDb();
 if(!db)throw Error('Voiceover storage unavailable');
 try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(VO_STORE_NAME,'readwrite');
  tx.oncomplete=()=>resolve();
  tx.onabort=()=>reject(tx.error??Error('Voiceover save aborted'));
  tx.onerror=()=>reject(tx.error??Error('Voiceover save failed'));
  try{run(tx.objectStore(VO_STORE_NAME));}catch(error){tx.abort();reject(error);}
 });}finally{db.close();}
}
export function saveVoiceoverToDb(record:StoredVoRecord):Promise<void>{
 return queueWrite(()=>writeVoiceover(store=>{store.put(record);}));
}
export function updateVoiceoverTranscriptInDb(id:string,transcript:string):Promise<void>{
 return queueWrite(()=>writeVoiceover(store=>{
  const request=store.get(id);
  request.onsuccess=()=>{
   const existing=request.result as StoredVoRecord|undefined;
   if(existing)store.put({...existing,transcript});
   else store.transaction.abort();
  };
 }));
}
export async function loadVoiceoversFromDb(): Promise<StoredVoRecord[]> {
  const db = await openVoDb();
  if (!db) return [];
  try {
    const records = await new Promise<StoredVoRecord[]>((resolve, reject) => {
      const tx = db.transaction(VO_STORE_NAME, 'readonly');
      const store = tx.objectStore(VO_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
    return records
      .filter((r) => r && r.blob instanceof Blob && r.blob.size > 0)
      .sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
  } catch {
    return [];
  } finally {
    db.close();
  }
}

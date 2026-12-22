import type { VideoProject } from '../types/studio';
import { loadVoiceoversFromDb } from './voStorage';
import { collectBlobReferences } from './mediaReferences';
import { inspectSnapshotMedia } from './snapshotMedia';

const DB = 'kinocraft_project_store';
const stableMediaKeys = new Map<string, string>();
const ownedMediaUrls = new Set<string>();
let loadedRevision: string | null | undefined;
const revisionOf = (s: Snapshot | LegacySnapshot | undefined): string | null => s ? (s.revision ?? 'legacy') : null;
const draftMediaProviders=new Set<()=>unknown>();
export function protectDraftMedia(provider:()=>unknown):()=>void {draftMediaProviders.add(provider);return ()=>{draftMediaProviders.delete(provider);};}
export function createManagedMediaUrl(blob:Blob):string {return ownedUrl(blob);}
/** Only for a newly created URL that was never returned to a consumer. */
export function discardUnpublishedMediaUrl(url:string):void {if(ownedMediaUrls.delete(url)){URL.revokeObjectURL(url);stableMediaKeys.delete(url);}}
function ownedUrl(blob:Blob):string { const url=URL.createObjectURL(blob); ownedMediaUrls.add(url); return url; }
/** Called only once a current snapshot is saved and no tool modal holds draft media. */
export function releaseUnusedProjectUrls(projects:VideoProject[], history:VideoProject[]):void {
  const keep=collectBlobReferences(projects,history,...Array.from(draftMediaProviders,p=>p()));
  for(const url of ownedMediaUrls) if(!keep.has(url)){URL.revokeObjectURL(url);ownedMediaUrls.delete(url);stableMediaKeys.delete(url);}
}
interface Snapshot { revision?: string; version: 2; projects: VideoProject[]; mediaKeys: string[]; missingKeys: string[] }
interface LegacySnapshot { revision?: string; version: 1; projects: VideoProject[]; media: Record<string, Blob> }
export interface SaveResult { missingMedia: number }
export { missingMediaReferences } from './snapshotMedia';
import { missingMediaReferences } from './snapshotMedia';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots');
      if (!db.objectStoreNames.contains('media')) db.createObjectStore('media');
    };
    let blocked = false;
    req.onsuccess = () => {
      if (blocked) { req.result.close(); return; }
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => { blocked = true; reject(new Error('Close other Kinocraft tabs and reload to unblock project storage.')); };
  });
}
/** Check existing media keys in one transaction without loading large Blobs. */
async function existingMediaKeys(keys: readonly string[]): Promise<Set<string>> {
  if (!keys.length) return new Set();
  const db = await open();
  try {
    return await new Promise<Set<string>>((resolve, reject) => {
      const found = new Set<string>();
      const tx = db.transaction('media', 'readonly');
      const store = tx.objectStore('media');
      for (const key of keys) {
        const request = store.getKey(key);
        request.onsuccess = () => { if (request.result !== undefined) found.add(key); };
      }
      tx.oncomplete = () => resolve(found);
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Media key check failed'));
    });
  } finally { db.close(); }
}
function replaceStrings(projects: VideoProject[], replacements: Map<string, string>): VideoProject[] {
  return JSON.parse(JSON.stringify(projects), (_key, value) => typeof value === 'string' ? replacements.get(value) ?? value : value);
}
function isValidProjects(projects: unknown): projects is VideoProject[] {
  return Array.isArray(projects) && projects.length > 0 && projects.every(p => p && typeof p.id === 'string' && Array.isArray(p.scenes) && p.scenes.length > 0 && p.scenes.every((s: { elements?: unknown }) => s && Array.isArray(s.elements)));
}
export async function loadProjects(fromBackup = false, allowMissing = false): Promise<VideoProject[] | null> {
  const db = await open();
  try {
    const tx = db.transaction(['snapshots','media'],'readonly');
    const read = <T>(store:string,key:string) => new Promise<T|undefined>((resolve,reject)=>{const r=tx.objectStore(store).get(key);r.onsuccess=()=>resolve(r.result as T|undefined);r.onerror=()=>reject(r.error);});
    const currentPromise=read<Snapshot|LegacySnapshot>('snapshots','current');
    const backupPromise=fromBackup?read<Snapshot|LegacySnapshot>('snapshots','previous'):currentPromise;
    const [current,snapshot]=await Promise.all([currentPromise,backupPromise]);
    if (!snapshot) { loadedRevision=revisionOf(current); if (fromBackup) throw new Error('No previous project snapshot is available.'); return null; }
    if (!isValidProjects(snapshot.projects)) throw new Error('Invalid project snapshot; existing data has not been overwritten.');
    const urls = new Map<string, string>();
    let records: ReadonlyArray<readonly [string, unknown]>;
    if (snapshot.version === 1) {
      if (!snapshot.media || typeof snapshot.media !== 'object' || Array.isArray(snapshot.media)) throw new Error('Invalid legacy project media manifest; existing data has not been overwritten.');
      records = Object.entries(snapshot.media);
    } else if (snapshot.version === 2) {
      if (!Array.isArray(snapshot.mediaKeys) || !snapshot.mediaKeys.every(key=>typeof key==='string') || (snapshot.missingKeys!==undefined && (!Array.isArray(snapshot.missingKeys)||!snapshot.missingKeys.every(key=>typeof key==='string')))) throw new Error('Invalid project media manifest; existing data has not been overwritten.');
      records = await Promise.all([...new Set(snapshot.mediaKeys)].map(async key => [key, await read<Blob>('media', key)] as const));
    } else throw new Error('Unsupported project snapshot version.');
    const {available,missing}=inspectSnapshotMedia(snapshot.projects,records,snapshot.version===2?snapshot.missingKeys??[]:[]);
    if(missing.length&&!allowMissing)throw new Error(`${missing.length} referenced media file(s) missing from the ${fromBackup?'backup':'current'} snapshot. Try the previous snapshot; no data has been overwritten.`);
    try {
      for(const [key,blob] of available){
        const url=ownedUrl(blob);urls.set(key,url);
        if(snapshot.version===2)stableMediaKeys.set(url,key);
      }
      const projects=replaceStrings(snapshot.projects,urls);
      loadedRevision=revisionOf(current);
      return projects;
    }catch(error){for(const url of urls.values())discardUnpublishedMediaUrl(url);throw error;}
  } finally { db.close(); }
}

/** Recover legacy voiceovers from the old vault only when the name and duration match uniquely. */
export async function recoverLegacyVoiceovers(projects: VideoProject[]): Promise<VideoProject[]> {
  if (!projects.some(p => p.voiceover?.audioUrl.startsWith('blob:'))) return projects;
  const vault = await loadVoiceoversFromDb();
  return Promise.all(projects.map(async project => {
    const vo = project.voiceover;
    if (!vo?.audioUrl.startsWith('blob:')) return project;
    try { const response = await fetch(vo.audioUrl); const ok = response.ok; await response.body?.cancel().catch(() => {}); if (ok) return project; } catch { /* expired URL */ }
    const matches = vault.filter(r => r.name === vo.name && Math.abs(r.durationSec - vo.durationSec) < 0.05);
    return matches.length === 1 ? {...project, voiceover: {...vo, audioUrl: ownedUrl(matches[0].blob)}} : project;
  }));
}

/** Persist project metadata and new media in a single transaction; reuse existing media on subsequent edits. */
export async function saveProjects(projects: VideoProject[], history: VideoProject[] = []): Promise<SaveResult> {
  if (!isValidProjects(projects)) throw new Error('Invalid project data');
  const urls = collectBlobReferences(projects);
  const protectedKeys = new Set([...collectBlobReferences(history)].map(value => stableMediaKeys.get(value) ?? value));
  const replacements = new Map<string, string>();
  const newMedia = new Map<string, Blob>();
  const missingKeys: string[] = [];
  const availableKeys = await existingMediaKeys([...new Set([...urls].map(url => stableMediaKeys.get(url)).filter((key): key is string => Boolean(key)))]);
  for (const url of urls) {
    const existing = stableMediaKeys.get(url);
    // Rehydrate from the live object URL if another save has collected this record.
    if (existing && availableKeys.has(existing)) { replacements.set(url, existing); continue; }
    let blob: Blob;
    try { const response = await fetch(url); if (!response.ok) throw new Error('Media unavailable'); blob = await response.blob(); }
    catch { missingKeys.push(url); continue; }
    // Use the original object URL as a stable storage key. It is never used for playback after reload.
    replacements.set(url, url);
    newMedia.set(url, blob);
  }
  const snapshot: Snapshot = { revision: crypto.randomUUID(), version: 2, projects: replaceStrings(projects, replacements), mediaKeys: [...new Set(replacements.values())], missingKeys };
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      let conflict=false;
      let unchanged=false;
      const tx = db.transaction(['snapshots', 'media'], 'readwrite');
      const media = tx.objectStore('media');
      for (const [key, blob] of newMedia) media.put(blob, key);
      // Verify reused media still exists inside this transaction (other tabs may save).
      for (const key of snapshot.mediaKeys) {
        const request = media.getKey(key);
        request.onsuccess = () => { if (request.result === undefined) tx.abort(); };
      }
      const snapshots = tx.objectStore('snapshots');
      const priorRequest = snapshots.get('current');
      // Only collect from this dedicated project-media store, never the imported asset or voiceover vault.
      // A save with unresolved media must not delete anything.
      priorRequest.onsuccess = () => {
        const prior = priorRequest.result as Snapshot | LegacySnapshot | undefined;
        if (loadedRevision === undefined || revisionOf(prior) !== loadedRevision) { conflict=true; tx.abort(); return; }
        // A tab that merely opens an unchanged project must not invalidate another editor's revision.
        if(prior?.version===2 && JSON.stringify(prior.projects)===JSON.stringify(snapshot.projects) && JSON.stringify(prior.mediaKeys)===JSON.stringify(snapshot.mediaKeys) && JSON.stringify(prior.missingKeys)===JSON.stringify(snapshot.missingKeys)) { unchanged=true; snapshot.revision=prior.revision; }
        const backupRequest = snapshots.get('previous');
        backupRequest.onsuccess = () => {
          const existingBackup = backupRequest.result as Snapshot | LegacySnapshot | undefined;
          // Never replace a good recovery snapshot with invalid or incomplete metadata.
          const usable = (value: Snapshot | LegacySnapshot | undefined) => Boolean(value && isValidProjects(value.projects) && (value.version === 1 || (value.version === 2 && Array.isArray(value.mediaKeys) && !value.missingKeys?.length)));
          const commit = (priorComplete:boolean) => {
          const backup = unchanged ? existingBackup : priorComplete ? prior : existingBackup;
          if (!unchanged) { if (priorComplete) snapshots.put(prior, 'previous'); snapshots.put(snapshot, 'current'); }
          if (!unchanged && !missingKeys.length) {
            const keep = new Set([...snapshot.mediaKeys, ...protectedKeys, ...(backup?.version === 2 && Array.isArray(backup.mediaKeys) ? backup.mediaKeys : [])]);
            const cursor = media.openKeyCursor();
            cursor.onsuccess = () => { const item = cursor.result; if (!item) return; if (typeof item.primaryKey === 'string' && !keep.has(item.primaryKey)) media.delete(item.primaryKey); item.continue(); };
          }
          };
          if(!usable(prior)) {commit(false);return;}
          if(prior?.version===1){if(!prior.media||typeof prior.media!=='object'||Array.isArray(prior.media)){commit(false);return;}commit(!inspectSnapshotMedia(prior.projects,Object.entries(prior.media)).missing.length);return;}
          if(prior?.version!==2||!prior.mediaKeys.every(key=>typeof key==='string')){commit(false);return;}
          if(missingMediaReferences(prior.projects,new Set(prior.mediaKeys)).length){commit(false);return;}
          if(!prior.mediaKeys.length){commit(true);return;}
          let remaining=prior.mediaKeys.length, complete=true;
          for(const key of prior.mediaKeys){const check=media.get(key);check.onsuccess=()=>{if(!(check.result instanceof Blob))complete=false;if(--remaining===0)commit(complete);};}
        };
      };
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(conflict ? new Error('Another Kinocraft tab changed the saved projects. Your changes were not written. Keep this tab open; review the other tab before reloading.') : tx.error ?? new Error('Project save failed'));
    });
    loadedRevision=revisionOf(snapshot);
    for (const [url, key] of replacements) stableMediaKeys.set(url, key);
    return {missingMedia: missingKeys.length};
  } finally { db.close(); }
}

import {
  parseLocalDirection, LOCAL_DIRECTOR_ENABLED_KEY, LOCAL_MODEL_ID, modelWeightsCached, type LocalSceneDirection,
} from './localDirector';
import {engineReviewPrompt,type EngineReviewRequest} from './engineLocalReviewProtocol';
const activeSessions=new Set<()=>void>();

/**
 * Client side of the optional Local director. Default OFF; the worker
 * (and therefore the ~1426 MB model download) only starts when the
 * user enables it and builds scenes. Toggle off terminates any
 * worker and deletes the model's Cache Storage entries — fully
 * removed, rule-based direction untouched. Whisper's cache entries
 * are never touched (only local model URLs are deleted).
 */

export function localDirectorEnabled(): boolean {
  try { return localStorage.getItem(LOCAL_DIRECTOR_ENABLED_KEY) === '1'; } catch { return false; }
}

export async function setLocalDirectorEnabled(enabled: boolean): Promise<void> {
  try {
    if (enabled) localStorage.setItem(LOCAL_DIRECTOR_ENABLED_KEY, '1');
    else localStorage.removeItem(LOCAL_DIRECTOR_ENABLED_KEY);
  } catch { /* storage unavailable: stays off */ }
  if (!enabled) { for(const close of [...activeSessions])close(); await removeLocalModelCache(); }
  else { try { await navigator.storage?.persist?.(); } catch { /* best effort */ } }
}

/** Delete only local model model entries from Cache Storage. */
export async function removeLocalModelCache(): Promise<number> {
  let removed = 0;
  try {
    if (typeof caches === 'undefined') return 0;
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const modelName = LOCAL_MODEL_ID.split('/').pop() ?? '';
        if ((modelName && request.url.includes(modelName)) || /Qwen2\.5-0\.5B/i.test(request.url)) {
          if (await cache.delete(request)) removed++;
        }
      }
    }
  } catch { /* cache API unavailable */ }
  return removed;
}

/** Is the model already downloaded in this browser? */
export async function localModelCached(): Promise<boolean> {
  try {
    if (typeof caches === 'undefined') return false;
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const r of await cache.keys()) urls.push(r.url);
    }
    return modelWeightsCached(urls);
  } catch { return false; }
}

export interface LocalDirectorRunResult {
  direction: LocalSceneDirection[] | null;
  /** Human-readable outcome for the PulseCut status line. */
  status: string;
  elapsedMs?: number;
}

/**
 * Run local model over the whole script once. Never throws: failure,
 * timeout or invalid JSON returns direction=null and PulseCut
 * continues with rule-based direction.
 */
export interface LocalDirectorSession {
  direction:Promise<LocalDirectorRunResult>;
  review:(requests:readonly EngineReviewRequest[])=>Promise<unknown>;
  close:()=>void;
}
/** A single worker/model lifetime for initial plan and serial engine reviews. */
export function openLocalDirectorSession(captions:readonly string[],onProgress:(message:string)=>void,timeoutMs=10*60*1000,signal?:AbortSignal):LocalDirectorSession{
 let worker:Worker|undefined,closed=false,ready=false;
 let pending:{resolve:(v:any)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>}|undefined;
 const fail=(e:Error)=>{if(pending){const p=pending;pending=undefined;clearTimeout(p.timer);p.reject(e);}};
 const close=()=>{if(closed)return;closed=true;ready=false;fail(Error(signal?.aborted?'Local director cancelled.':'Local director session closed.'));worker?.terminate();activeSessions.delete(close);signal?.removeEventListener('abort',close);};
 activeSessions.add(close);signal?.addEventListener('abort',close,{once:true});
 const ask=(payload:unknown,ms:number):Promise<any>=>new Promise((resolve,reject)=>{
  if(closed||signal?.aborted||!worker||pending){reject(Error('Local director session unavailable.'));return;}
  pending={resolve,reject,timer:setTimeout(()=>{fail(Error('Local director timed out.'));close();},ms)};
  try{worker.postMessage(payload);}catch(e){fail(Error('Local director worker failed to start.'));close();}
 });
 const direction=(async():Promise<LocalDirectorRunResult>=>{
  try{
   if(signal?.aborted)throw Error('Local director cancelled.');
   const cached=await localModelCached();if(closed||signal?.aborted)throw Error('Local director cancelled.');
   worker=new Worker(new URL('./localDirector.worker.ts', import.meta.url),{type:'module'});
   worker.onmessage=({data})=>{
    if(closed||signal?.aborted)return;
    if(data.progress){onProgress(data.progress);return;}
    if(data.error){fail(Error(String(data.error).slice(0,120)));close();return;}
    if(pending){const p=pending;pending=undefined;clearTimeout(p.timer);p.resolve(data);}
   };
   worker.onerror=()=>{fail(Error('Local director worker failed.'));close();};
   const data=await ask({captions:[...captions],cached},timeoutMs);
   const parsed=parseLocalDirection(data.text??'',captions.length);
   if(!parsed)throw Error('Local director returned unusable direction.');
   ready=true;
   return {direction:parsed,elapsedMs:data.elapsedMs,status:`Local director read the whole script (${data.device??'device'}, ${Math.round((data.elapsedMs??0)/1000)}s).`};
  }catch(e){close();return {direction:null,status:signal?.aborted?'Local director cancelled.':`${e instanceof Error?e.message:'Local director unavailable.'} Using rule-based direction.`};}
 })();
 const review=async(requests:readonly EngineReviewRequest[])=>{
  await direction;if(!ready||closed||signal?.aborted)throw Error('Local review session unavailable.');
  const prompt=engineReviewPrompt(requests);
  const data=await ask({review:prompt},Math.min(timeoutMs,120000));
  if(typeof data.reviewText!=='string')throw Error('Invalid local review response.');
  return data.reviewText;
 };
 return {direction,review,close};
}
export async function runLocalDirector(captions:readonly string[],onProgress:(message:string)=>void,timeoutMs=10*60*1000,signal?:AbortSignal):Promise<LocalDirectorRunResult>{
 const session=openLocalDirectorSession(captions,onProgress,timeoutMs,signal);
 try{return await session.direction;}finally{session.close();}
}

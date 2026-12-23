import {
  parseLocalDirectionSalvage, LOCAL_DIRECTOR_ENABLED_KEY, LOCAL_MODEL_CACHE_NAMES, LOCAL_MODEL_NAME, modelWeightsCached, type LocalSceneDirection,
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
  if (!enabled) { for(const close of [...activeSessions])close(); /* Cache kept: model downloads once (owner 2026-12-23). */ }
  else { try { await navigator.storage?.persist?.(); } catch { /* best effort */ } }
}

let cachedMemo: { value: boolean; at: number } | undefined;
/** Delete only local model model entries from Cache Storage. */
export async function removeLocalModelCache(): Promise<number> {
  cachedMemo = undefined;
  let removed = 0;
  try {
    if (typeof caches === 'undefined') return 0;
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        if (LOCAL_MODEL_CACHE_NAMES.some(n => n && request.url.includes(n)) || /Qwen2\.5-0\.5B/i.test(request.url)) {
          if (await cache.delete(request)) removed++;
        }
      }
    }
  } catch { /* cache API unavailable */ }
  return removed;
}

/** Is the model already downloaded in this browser? Memoized for
 * 30s and bounded at 2s: a stalled Cache Storage returns the last
 * known status instead of hanging the PulseCut status line. */
export async function localModelCached(): Promise<boolean> {
  if (cachedMemo && Date.now() - cachedMemo.at < 30000) return cachedMemo.value;
  return (async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const scan = (async () => {
        if (typeof caches === 'undefined') return false;
        const urls: string[] = [];
        for (const name of await caches.keys()) {
          const cache = await caches.open(name);
          for (const r of await cache.keys()) urls.push(r.url);
        }
        return modelWeightsCached(urls);
      })();
      const value = await Promise.race([
        scan,
        new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(cachedMemo?.value ?? false), 2000); }),
      ]);
      // Only a positive is memoized: weights stay cached until
      // removed, while a negative may flip when a download ends.
      if (value) cachedMemo = { value, at: Date.now() };
      return value;
    } catch { return cachedMemo?.value ?? false; }
    finally { if (timer !== undefined) clearTimeout(timer); }
  })();
}

export const LOCAL_DIRECTOR_STATUS_KEY = 'kinocraft.localDirector.lastStatus';
export function lastLocalDirectorStatus(): string {
  try { return localStorage.getItem(LOCAL_DIRECTOR_STATUS_KEY) ?? ''; } catch { return ''; }
}
function saveLocalDirectorStatus(status: string): void {
  try { localStorage.setItem(LOCAL_DIRECTOR_STATUS_KEY, status); } catch { /* best effort */ }
}

export interface LocalDirectorRunResult {
  direction: (LocalSceneDirection | null)[] | null;
  /** Human-readable outcome for the PulseCut status line. */
  status: string;
  elapsedMs?: number;
}

/**
 * Run local model over the whole script once. Never throws: failure
 * or invalid JSON returns direction=null and PulseCut continues with
 * rule-based direction. On timeout, usable partial rows the worker
 * already posted (one message per finished batch) are returned as
 * the direction — rule direction fills only the unplanned scenes —
 * instead of discarding everything (2026-12-23 timeout fix).
 */
export interface LocalDirectorSession {
  direction:Promise<LocalDirectorRunResult>;
  review:(requests:readonly EngineReviewRequest[])=>Promise<unknown>;
  close:()=>void;
}
/** A single worker/model lifetime for initial plan and serial engine reviews. */
export function openLocalDirectorSession(captions:readonly string[],onProgress:(message:string)=>void,timeoutMs=10*60*1000,signal?:AbortSignal):LocalDirectorSession{
 // A single quantized model can consume several GB. Concurrent sessions
 // must not instantiate a second worker, even from a different modal.
 if(activeSessions.size){
  const direction=Promise.resolve<LocalDirectorRunResult>({direction:null,status:'Local director already busy. Using rule-based direction.'});
  return {direction,review:async()=>{throw Error('Local director already busy.');},close:()=>{}};
 }
 let worker:Worker|undefined,closed=false,ready=false,serial=0,lastProgress=-Infinity;
 // Cumulative rows from finished batches; kept so a timeout returns
 // the scenes Qwen already planned instead of nothing.
 let partialText='';
 let pending:{id:number;expected:'direction'|'review';resolve:(v:any)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>;extend:()=>void}|undefined;
 let releaseClosed!:()=>void;
 const closedSignal=new Promise<void>(resolve=>{releaseClosed=resolve;});
 const fail=(e:Error)=>{if(pending){const p=pending;pending=undefined;clearTimeout(p.timer);p.reject(e);}};
 const close=()=>{if(closed)return;closed=true;ready=false;releaseClosed();fail(Error(signal?.aborted?'Local director cancelled.':'Local director session closed.'));
  const current=worker;worker=undefined;
  try{if(current){current.onmessage=null;current.onerror=null;current.onmessageerror=null;current.terminate();}}catch{/* disposal must never propagate into the editor */}
  finally{activeSessions.delete(close);signal?.removeEventListener('abort',close);}
 };
 const fatal=(message:string)=>{fail(Error(message));close();};
 activeSessions.add(close);signal?.addEventListener('abort',close,{once:true});
 const boundedTimeout=Number.isFinite(timeoutMs)&&timeoutMs>0?Math.min(timeoutMs,15*60*1000):10*60*1000;
 const ask=(payload:Record<string,unknown>,expected:'direction'|'review',ms:number):Promise<any>=>new Promise((resolve,reject)=>{
  if(closed||signal?.aborted||!worker||pending){reject(Error('Local director session unavailable.'));return;}
  const id=++serial;
  const onTimeout=()=>{
   // Direction timeout with usable partial rows: hand them back and
   // terminate the worker (it is mid-generation); the session cannot
   // review afterwards, ready stays false. No usable partial (still
   // loading, or every finished batch failed) = old behaviour.
   if(expected==='direction'&&partialText&&
      parseLocalDirectionSalvage(partialText,captions.length).some(Boolean)){
    const p=pending;pending=undefined;
    p?.resolve({timedOutPartial:true,partialText});
    close();
    return;
   }
   fatal('Local director timed out.');
  };
  const deadline=Date.now()+Math.min(ms,15*60*1000);
  pending={id,expected,resolve,reject,timer:setTimeout(onTimeout,ms),extend:()=>{
   // Slow-but-alive (Vega 8 load/inference heartbeat or partial):
   // push the deadline out, never past the absolute cap.
   if(!pending||pending.id!==id)return;
   const left=deadline+3*60*1000-Date.now();
   if(left<=0)return;
   clearTimeout(pending.timer);
   pending.timer=setTimeout(onTimeout,Math.min(3*60*1000,left));
  }};
  try{worker.postMessage({...payload,requestId:id});}catch{fatal('Local director worker failed to start.');}
 });
 const cachedHint=async()=>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([
   localModelCached(),
   closedSignal.then(()=>false),
   new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),Math.min(2000,boundedTimeout));}),
  ]);}finally{if(timer!==undefined)clearTimeout(timer);}
 };
 const direction=(async():Promise<LocalDirectorRunResult>=>{
  const started=Date.now();
  try{
   if(signal?.aborted)throw Error('Local director cancelled.');
   const cached=await cachedHint();if(closed||signal?.aborted)throw Error('Local director cancelled.');
   const remaining=boundedTimeout-(Date.now()-started);
   // Never spawn the heavy worker with no time left to run it.
   if(remaining<20)throw Error('Local director timed out.');
   worker=new Worker(new URL('./localDirector.worker.ts', import.meta.url),{type:'module'});
   worker.onmessage=({data})=>{
    if(closed||signal?.aborted||!pending)return;
    if(!data||typeof data!=='object'||Array.isArray(data)||!Number.isSafeInteger(data.requestId)){fatal('Local director worker returned malformed data.');return;}
    if(data.requestId!==pending.id)return; // stale response from an earlier request
    if(typeof data.error==='string'&&data.error){fatal(data.error.slice(0,120));return;}
    // Partial rows after each finished batch: keep the latest, then
    // still surface its progress line below. Oversized payloads are
    // ignored (previous partial kept), never fatal.
    const hasPartial=pending.expected==='direction'&&typeof data.partialText==='string';
    if(hasPartial&&data.partialText.length<=1000000)partialText=data.partialText;
    if(hasPartial||typeof data.progress==='string')pending.extend();
    if(typeof data.progress==='string'&&data.progress){
      const now=Date.now();
      // Batch-done lines (with ETA) always surface; load chatter throttles.
      if(hasPartial||now-lastProgress>=500){lastProgress=now;try{onProgress(`${data.progress.slice(0,260)} (${Math.round((Date.now()-started)/1000)}s)`);}catch{fatal('Local director progress callback failed.');}}
      return;
    }
    if(hasPartial)return; // partial without a progress line: stored, keep waiting
    if(pending.expected==='direction'?typeof data.text!=='string':typeof data.reviewText!=='string'){
      fatal('Local director worker returned an unexpected response.');return;
    }
    const p=pending;pending=undefined;clearTimeout(p.timer);p.resolve(data);
   };
   worker.onerror=(event)=>{event?.preventDefault?.();fatal('Local director worker failed.');};
   worker.onmessageerror=()=>fatal('Local director worker message could not be decoded.');
   const data=await ask({captions:[...captions],cached},'direction',remaining);
   if(data?.timedOutPartial){
    // Worker already terminated by the timeout path; usable rows
    // were verified there. Rule direction fills the rest downstream.
    const parsed=parseLocalDirectionSalvage(data.partialText,captions.length);
    const usable=parsed.filter(Boolean).length;
    const elapsedMs=Date.now()-started;
    const status=`${LOCAL_MODEL_NAME} planned ${usable} of ${captions.length} scenes, timed out after ${Math.round(elapsedMs/1000)}s; rule direction filled the rest.`;
    saveLocalDirectorStatus(status);
    return {direction:parsed,elapsedMs,status};
   }
   if(closed||signal?.aborted)throw Error('Local director cancelled.');
   const parsed=parseLocalDirectionSalvage(data.text,captions.length);
   const usable=parsed.filter(Boolean).length;
   if(!usable)throw Error(`${LOCAL_MODEL_NAME} ran but returned no usable scene plan.`);
   ready=true;cachedMemo={value:true,at:Date.now()};
   const elapsedMs=typeof data.elapsedMs==='number'&&Number.isFinite(data.elapsedMs)&&data.elapsedMs>=0?data.elapsedMs:undefined;
   const device=typeof data.device==='string'?data.device.slice(0,30):'device';
   const secs=Math.round((elapsedMs??0)/1000);
   const status=usable===captions.length
     ? `${LOCAL_MODEL_NAME} read the whole script and planned all ${usable} scenes (${device}, ${secs}s).`
     : `${LOCAL_MODEL_NAME} planned ${usable} of ${captions.length} scenes (${device}, ${secs}s); rule direction filled the other ${captions.length-usable}.`;
   saveLocalDirectorStatus(status);
   return {direction:parsed,elapsedMs,status};
  }catch(e){
   close();
   // Clean stop: whatever batches finished before the abort/close/
   // error are usable; rule direction fills only the rest. The
   // worker is already terminated by close(), so nothing hangs.
   if(partialText){
    const parsed=parseLocalDirectionSalvage(partialText,captions.length);
    const usable=parsed.filter(Boolean).length;
    if(usable){
     const why=signal?.aborted?'cancelled':(e instanceof Error?e.message:'stopped');
     const status=`${LOCAL_MODEL_NAME} planned ${usable} of ${captions.length} scenes before stopping (${why}); rule direction filled the rest.`;
     saveLocalDirectorStatus(status);
     return {direction:parsed,elapsedMs:Date.now()-started,status};
    }
   }
   const status=signal?.aborted?'Local director cancelled.':`${LOCAL_MODEL_NAME} model did NOT run (${e instanceof Error?e.message:'unavailable'}). This video used rule-based direction only — Qwen planning was not used.`;
   saveLocalDirectorStatus(status);return {direction:null,status};
  }
 })();
 const review=async(requests:readonly EngineReviewRequest[])=>{
  await direction;if(!ready||closed||signal?.aborted)throw Error('Local review session unavailable.');
  const prompt=engineReviewPrompt(requests);
  try{
   const data=await ask({review:prompt},'review',Math.min(boundedTimeout,120000));
   if(closed||signal?.aborted||typeof data.reviewText!=='string')throw Error('Invalid local review response.');
   return data.reviewText;
  }catch(e){close();throw e;}
 };
 return {direction,review,close};
}
export async function runLocalDirector(captions:readonly string[],onProgress:(message:string)=>void,timeoutMs=10*60*1000,signal?:AbortSignal):Promise<LocalDirectorRunResult>{
 const session=openLocalDirectorSession(captions,onProgress,timeoutMs,signal);
 try{return await session.direction;}finally{session.close();}
}

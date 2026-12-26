import {readRecovery,saveRecovery,clearRecovery,recoveryToken,portableAudioSnapshot,type RecoverySession} from './editorRecovery';
import { requireLayerFonts } from './layerFonts';
import { requireCaptionFont } from './captionFonts';
import type { AspectRatio, VideoProject } from '../types/studio';
import { getCanvasDimensions, getTotalDuration } from './timeline';
import { makeLayoutExportPayload } from './layoutExportPayload';
import { hasOfflineAudio, streamOfflineAudio } from './offlineExportAudio';
import { exportJsonRequest } from './exportRequest';
import { LAYOUT_BATCH_SIZE } from '../../layoutFrameBatch.mjs';

export async function renderProjectOffline(project: VideoProject, options: {
  aspectRatio: AspectRatio; resolution:'720p'|'1080p'; fps:24|30|60; format:'mp4'|'webm'; repairGeneratedColors?:boolean; signal?:AbortSignal; onProgress:(percent:number)=>void;
}): Promise<{url:string; size:number; extension:string; inspection: {index:number;sceneIndex?:number;flags:string[]}[]; sampleCount:number; repair?:{attempted:number;accepted:{sceneIndex:number;frame:number;layers:number}[]}}> {
  if(project.scenes.some(s=>s.elements.some(e=>!e.hidden&&e.mediaKind==='video'&&e.imageUrl)))throw Error('Video slots require Frame-exact 60fps export.');
  const {width,height}=getCanvasDimensions(options.aspectRatio,options.resolution);
  const duration=getTotalDuration(project.scenes);
  if (!Number.isFinite(duration)||duration<=0||duration>1800) throw new Error('Offline export supports projects up to 30 minutes');
  const fps=Math.max(60,options.fps); const frames=Math.max(1,Math.ceil(duration*fps-1e-8));
  const signal=options.signal;
  signal?.throwIfAborted();
  if (project.showCaptions && !project.captionStyle?.lyricMotion) await requireCaptionFont(project.captionStyle?.fontFamily);
  await requireLayerFonts(project);
  await document.fonts.ready;
  signal?.throwIfAborted();
  const payload=await makeLayoutExportPayload(project,options.aspectRatio,signal);
  const audio=hasOfflineAudio(project);
  const request=(path:string,init:RequestInit={})=>exportJsonRequest(path,init,signal);
  const id=crypto.randomUUID();
  let delivered=false;
  let inspection: {index:number;sceneIndex?:number;flags:string[]}[]=[];
  let sampleCount=0;
  let heartbeat:ReturnType<typeof setInterval>|undefined;
  const cancelRemote=()=>fetch(`/api/offline-export/${id}`,{method:'DELETE',keepalive:true,signal:AbortSignal.timeout(5000)}).catch(()=>{});
  const pageExit=()=>{void cancelRemote();};
  window.addEventListener('pagehide',pageExit);
  try {
    const started=await request('',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,width,height,frames,fps,format:options.format,audio:!!audio})});
    if(started.id!==id)throw new Error('Export session not created');
    heartbeat=setInterval(()=>{void request(`/${id}/heartbeat`,{method:'POST'}).catch(()=>{});},30000);
    if(audio)await streamOfflineAudio(project,frames/fps,async(offset,bytes)=>{await request(`/${id}/audio-chunk/${offset}`,{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:new Blob([bytes as Uint8Array<ArrayBuffer>])});},signal);
    const init=await exportJsonRequest(`/${id}/layout-init`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,repairGeneratedColors:options.repairGeneratedColors===true})},signal,options.repairGeneratedColors?1800000:120000);
    // Frame capture and encoding happen on the backend, with one frame in flight.
    for(let i=0;i<frames;){
      signal?.throwIfAborted();
      const count=Math.min(LAYOUT_BATCH_SIZE,frames-i);
      const receipt=await exportJsonRequest(`/${id}/layout-batch/${i}/${count}`,{method:'POST'},signal, count*80000+10000);
      if(i+count===frames){inspection=Array.isArray(receipt.inspection)?receipt.inspection:[];sampleCount=Number.isSafeInteger(receipt.sampleCount)?receipt.sampleCount:0;}
      if(receipt.next!==i+count)throw Error('Unexpected export frame receipt');
      i+=count;
      options.onProgress(Math.min(95,Math.floor(i/frames*95)));
    }
    const response=await request(`/${id}/finish`,{method:'POST'});
    if(!Number.isSafeInteger(response.size)||response.size<=0||response.downloadUrl!==`/api/offline-export/${id}/download`)throw new Error('Invalid encoded video receipt');
    signal?.throwIfAborted(); delivered=true;
    options.onProgress(100);return {url:response.downloadUrl,size:response.size,extension:options.format,inspection,sampleCount,repair:init.repair??undefined};
  } finally {if(heartbeat)clearInterval(heartbeat);window.removeEventListener('pagehide',pageExit);if(!delivered)await cancelRemote();}
}

/** Recovery is opt-in; serialize editor operations across tabs of the same origin. */
export async function recoverEditorExport(project:VideoProject, options:{aspectRatio:AspectRatio;resolution:'720p'|'1080p';fps:24|30|60;format:'mp4'|'webm';signal?:AbortSignal;onProgress:(n:number)=>void}, resume=false){
 return navigator.locks.request('kinocraft-export-recovery', {ifAvailable:true}, async lock=>{
  if(!lock)throw Error('Another editor is recovering an export');
  let session=await readRecovery();
  const signal=options.signal;
  if(!resume){
   if(session)throw Error('Resume or discard the existing recovery first');
   const snapshot=await portableAudioSnapshot(project,signal);
   await requireLayerFonts(project);if(project.showCaptions&&!project.captionStyle?.lyricMotion)await requireCaptionFont(project.captionStyle?.fontFamily);await document.fonts.ready;
   const duration=getTotalDuration(project.scenes);
   if(!Number.isFinite(duration)||duration<=0||duration>1800)throw Error('Invalid export duration');
   session={id:crypto.randomUUID(),token:recoveryToken(),project:snapshot,payload:{...await makeLayoutExportPayload(snapshot,options.aspectRatio,signal),repairGeneratedColors:false},settings:{...getCanvasDimensions(options.aspectRatio,options.resolution),frames:Math.max(1,Math.ceil(duration*Math.max(60,options.fps)-1e-8)),fps:Math.max(60,options.fps) as 60,format:options.format,audio:hasOfflineAudio(snapshot),recoverable:true},created:Date.now(),ratio:options.aspectRatio};
   await saveRecovery(session);
  }
  if(!session)throw Error('No interrupted export');
  const {id,token,settings,payload}=session;
  const request=(path:string,init:RequestInit={},timeout?:number)=>exportJsonRequest(path,{...init,headers:{...Object.fromEntries(new Headers(init.headers)), 'x-export-token':token}},signal,timeout);
  let next=0,audioSamples=0;
  const pause=()=>exportJsonRequest('/'+id+'/pause',{method:'POST',headers:{'x-export-token':token}},undefined,10000).catch(()=>{});
  try{
   if(resume){
    // A completed output may still be available after a browser interruption.
    const existing=await fetch('/api/offline-export/'+id+'/download',{method:'HEAD',headers:{'x-export-token':token},cache:'no-store',signal});
    if(existing.ok){const size=Number(existing.headers.get('content-length'));await existing.body?.cancel();if(!Number.isSafeInteger(size)||size<=0)throw Error('Invalid saved video size');options.onProgress(100);return {url:'/api/offline-export/'+id+'/download',size,extension:settings.format,authenticated:true as const};}
    await pause();
    const receipt=await request('/'+id+'/resume',{method:'POST'},3600000);
    next=receipt.next;audioSamples=receipt.audioSamples;
   }else await request('',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,...settings})});
   if(settings.audio)await streamOfflineAudio(session.project,settings.frames/settings.fps,async(offset,bytes)=>{
    const end=offset+bytes.length/4;if(end<=audioSamples)return;
    const start=Math.max(offset,audioSamples);
    await request('/'+id+'/audio-chunk/'+start,{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:new Blob([bytes.slice((start-offset)*4) as Uint8Array<ArrayBuffer>])});
   },signal);
   await request('/'+id+'/layout-init',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   for(let i=next;i<settings.frames;){const count=Math.min(LAYOUT_BATCH_SIZE,settings.frames-i);const receipt=await request('/'+id+'/layout-batch/'+i+'/'+count,{method:'POST'},count*80000+10000);if(receipt.next!==i+count)throw Error('Unexpected recovery receipt');i+=count;options.onProgress(Math.floor(i/settings.frames*95));}
   await request('/'+id+'/finish',{method:'POST'});
   const response=await fetch('/api/offline-export/'+id+'/download',{method:'HEAD',headers:{'x-export-token':token},cache:'no-store',signal});
   if(!response.ok)throw Error('Authenticated download failed');
   const size=Number(response.headers.get('content-length'));await response.body?.cancel();if(!Number.isSafeInteger(size)||size<=0)throw Error('Invalid saved video size');options.onProgress(100);return {url:'/api/offline-export/'+id+'/download',size,extension:settings.format,authenticated:true as const};
  }catch(e){await pause();throw e;}
 });
}
export async function discardEditorExport(){
 await navigator.locks.request('kinocraft-export-recovery',{ifAvailable:true},async lock=>{
  if(!lock)throw Error('Export is active in another editor');
  const session=await readRecovery();if(!session)return;
  await exportJsonRequest('/'+session.id+'/discard',{method:'POST',headers:{'x-export-token':session.token}});
  await clearRecovery();
 });
}

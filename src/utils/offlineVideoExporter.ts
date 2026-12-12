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
  const {width,height}=getCanvasDimensions(options.aspectRatio,options.resolution);
  const duration=getTotalDuration(project.scenes);
  if (!Number.isFinite(duration)||duration<=0||duration>1800) throw new Error('Offline export supports projects up to 30 minutes');
  const frames=Math.max(1,Math.ceil(duration*options.fps-1e-8));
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
    const started=await request('',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,width,height,frames,fps:options.fps,format:options.format,audio:!!audio})});
    if(started.id!==id)throw new Error('Export session not created');
    heartbeat=setInterval(()=>{void request(`/${id}/heartbeat`,{method:'POST'}).catch(()=>{});},30000);
    if(audio)await streamOfflineAudio(project,frames/options.fps,async(offset,bytes)=>{await request(`/${id}/audio-chunk/${offset}`,{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:new Blob([bytes as Uint8Array<ArrayBuffer>])});},signal);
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

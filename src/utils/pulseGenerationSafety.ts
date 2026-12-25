import type {Scene} from '../types/studio';
import type {SubtitleCue} from './subtitles';
import {layerRenderability} from './layerRenderability';
/** Reject incomplete or unsynchronized output before touching the existing project. */
export function assertGeneratedScenes(scenes:readonly Scene[],duration:number,cues:readonly SubtitleCue[]=[]):void{
 if(!scenes.length||!Number.isFinite(duration)||duration<=0)throw Error('No valid generated timeline.');
 const ids=new Set<string>();let elapsed=0;
 const validWindow=(start:number,end:number,limit:number)=>Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end>start&&end<=limit+.003;
 for(let i=0;i<scenes.length;i++){
  const scene=scenes[i];
  if(!scene.id||ids.has(scene.id)||!Number.isFinite(scene.duration)||scene.duration<=0||!scene.elements.length)throw Error('Generated scene is incomplete or invalid.');
  ids.add(scene.id);
  const layerIds=new Set<string>();
  for(const layer of scene.elements){
   if(!layer.id||layerIds.has(layer.id))throw Error('Generated scene contains invalid layer identity.');
   layerIds.add(layer.id);
  }
  if(!scene.elements.some(layer=>layerRenderability(layer,scene.duration).possible))
   throw Error('Generated scene has no potentially visible layer.');
  const window=scene.captionWindow;
  if(window&&!validWindow(window.startSec,window.endSec,scene.duration))
   throw Error('Generated caption window is invalid.');
  for(const row of scene.captionRows??[])
   if(!validWindow(row.startSec,row.endSec,scene.duration))throw Error('Generated caption row is invalid.');
  if(cues.length){
   const cue=cues[i];
   if(!cue||!window||!validWindow(cue.startSec,cue.endSec,duration)||scene.caption!==cue.text||Math.abs(elapsed+window.startSec-cue.startSec)>.003||Math.abs(elapsed+window.endSec-cue.endSec)>.003)throw Error('Generated captions are out of sync.');
  }
  elapsed+=scene.duration;
 }
 if((cues.length&&scenes.length!==cues.length)||!Number.isFinite(elapsed)||Math.abs(elapsed-duration)>.003)throw Error('Generated timeline does not match the voiceover.');
}
/** Enforce the byte limit while reading the response, not after buffering the whole file. */
export async function readBoundedImage(response:Response,limit:number,signal:AbortSignal):Promise<Blob>{
 const type=(response.headers.get('content-type')??'').split(';')[0].trim().toLowerCase();
 const declared=Number(response.headers.get('content-length'));
 if(!response.ok||!response.body||!['image/jpeg','image/png','image/webp'].includes(type)||declared>limit){await response.body?.cancel().catch(()=>{});throw Error('Unsupported or oversized online image.');}
 const reader=response.body.getReader();const chunks:Uint8Array<ArrayBuffer>[]=[];let total=0;
 try{while(true){signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit)throw Error('Online image exceeds byte limit.');chunks.push(new Uint8Array(value));}signal.throwIfAborted();if(!total)throw Error('Empty online image.');return new Blob(chunks,{type});}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}

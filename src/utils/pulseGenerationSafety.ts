import type {Scene,CanvasElement} from '../types/studio';
import {mergeFragmentCues,type SubtitleCue} from './subtitles';
/** A real visible layer must have positive coverage in the canvas and
 * a nonempty lifetime. Hidden drafts do not qualify as a visual. */
export function hasVisiblePulseLayer(e:CanvasElement,duration:number):boolean {
 if(!e||e.hidden||!Number.isFinite(e.opacity)||e.opacity<=0||e.opacity>1||
    ![e.x,e.y,e.width,e.height].every(Number.isFinite)||e.width<=0||e.height<=0||
    e.x>=100||e.y>=100||e.x+e.width<=0||e.y+e.height<=0)return false;
 const c=e.clipWindow;
 if(c&&(!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<0||c.end>duration+.003||c.end<=c.start))return false;
 if(e.type==='image'&&!e.imageUrl&&!e.vectorForge&&!e.vectorGraphic)return false;
 if(['heading','body','callout','step-badge'].includes(e.type)&&!e.text?.trim())return false;
 return true;
}
/** Reject incomplete or unsynchronized output before touching the existing project. */
export function assertGeneratedScenes(scenes:readonly Scene[],duration:number,cues:readonly SubtitleCue[]=[]):void{
 if(!scenes.length||!Number.isFinite(duration)||duration<=0)throw Error('No valid generated timeline.');
 const ids=new Set<string>();let elapsed=0;const merged=cues.length?mergeFragmentCues(cues):cues;
 for(let i=0;i<scenes.length;i++){
  const scene=scenes[i];
  if(!scene.id||ids.has(scene.id)||!Number.isFinite(scene.duration)||scene.duration<=0||!scene.elements.length||!scene.elements.some(e=>hasVisiblePulseLayer(e,scene.duration)))throw Error('Generated scene is incomplete or has no visible content.');
  ids.add(scene.id);
  if(cues.length){
   const cue=merged[i],window=scene.captionWindow;
   if(!cue||!window||!Number.isFinite(window.startSec)||!Number.isFinite(window.endSec)||window.startSec<0||window.endSec>scene.duration+.003||window.endSec<=window.startSec||scene.caption!==cue.text||Math.abs(elapsed+window.startSec-cue.startSec)>.003||Math.abs(elapsed+window.endSec-cue.endSec)>.003)throw Error('Generated captions are out of sync.');
  }
  elapsed+=scene.duration;
 }
 if((cues.length&&scenes.length!==merged.length)||Math.abs(elapsed-duration)>.003)throw Error('Generated timeline does not match the voiceover.');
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

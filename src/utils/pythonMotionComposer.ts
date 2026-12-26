import type {AspectRatio, CanvasElement, Scene} from '../types/studio';
import type {PulseCutAnalysisResult} from './voiceoverEngine';
import type {SubtitleCue} from './subtitles';
import {cueSceneSpans} from './subtitles';
import {verifiedCueWords} from './semanticVisualBeats';
import {planPulseSourceContract} from './pulseSourceContract';
import {normalizeTracks} from './motionComposer';
import {validateVector} from './vectorDocument';

export const PYTHON_MOTION_VERSION='pulse-python-motion/1';
/** Only bounded source text, cue rows and acoustic timings leave the browser
 * in hosted mode. No audio, media blob/URL, account or project data. */
export async function generatePythonMotionScenes(analysis:PulseCutAnalysisResult,cues:readonly SubtitleCue[],ratio:AspectRatio,signal:AbortSignal):Promise<Scene[]>{
 const duration=analysis.profile.durationSec;
 const spans=cues.length?(analysis.visualSceneSpans??cueSceneSpans(cues,duration)):undefined;
 if(spans && spans.length!==analysis.segments.length)throw Error('Motion caption timing is out of sync.');
 const id=crypto.randomUUID();
 let elapsed=0;
 const segments=analysis.segments.map((bp,i)=>{
  const span=spans?.[i],length=span?.durationSec??bp.durationSec,startSec=elapsed;
  elapsed+=length;
  const caption=span?.caption??bp.caption;
  const visual=analysis.visualSceneSpans?.[i];
  const matching=cues.filter(c=>c.startSec>=startSec-.003&&c.endSec<=elapsed+.003);
  const rows=visual?.captionRows??(matching.length?matching.map(c=>({text:c.text,startSec:c.startSec-startSec,endSec:c.endSec-startSec,wordTimes:verifiedCueWords(c)?.map(w=>({...w,startSec:w.startSec-startSec,endSec:w.endSec-startSec}))})): [{text:caption,startSec:span?.captionWindow.startSec??0,endSec:span?.captionWindow.endSec??length}]);
  // Source-role analysis is an existing local input, not the motion
  // generator. Python makes all layout/choreography choices.
  const contract=planPulseSourceContract(caption);
  return {id:'python-motion-'+id+'-'+i,caption,duration:length,startSec,hasSrt:!!cues.length,rows:rows.map(r=>({text:r.text,startSec:Math.max(0,r.startSec),endSec:Math.min(length,r.endSec),...('wordTimes' in r&&r.wordTimes?{wordTimes:r.wordTimes}:{})})),
   beats:analysis.beats.filter(b=>b.timeSec>=startSec&&b.timeSec<elapsed&&b.strength>=.24).map(b=>b.timeSec-startSec).slice(0,120),
   pauses:analysis.pauses.filter(p=>p.endSec>startSec&&p.startSec<elapsed).map(p=>[Math.max(0,p.startSec-startSec),Math.min(length,p.endSec-startSec)]).slice(0,80),
   cadence:bp.cadenceRate,energy:bp.avgEnergy,claims:contract.claims.slice(0,12).map(c=>({text:c.mention.sourceText,subject:c.subject??null,role:c.role})),action:contract.action};
 });
 signal.throwIfAborted();
 const response=await fetch('/motion-compose',{method:'POST',headers:{'content-type':'application/json','accept':'application/json'},body:JSON.stringify({version:PYTHON_MOTION_VERSION,aspect:ratio,duration,segments}),signal:AbortSignal.any([signal,AbortSignal.timeout(60000)]),cache:'no-store'});
 const result=await response.json().catch(()=>null);
 if(!response.ok||result?.version!==PYTHON_MOTION_VERSION||result?.runtime!=='python')throw Error(result?.error??'Python motion composer unavailable. No old graphics fallback was used.');
 if(!Array.isArray(result.scenes)||result.scenes.length!==segments.length)throw Error('Python composer returned an incomplete timeline.');
 const COLOR=/^#[0-9a-f]{6}$/i;
 return result.scenes.map((raw:unknown,i:number)=>{
  const s=raw as Scene,src=segments[i],span=spans?.[i];
  if(!s||s.id!==src.id||s.caption!==src.caption||s.duration!==src.duration||s.motionDraft!=='python-editorial'||!COLOR.test(s.backgroundColor)||!Array.isArray(s.elements)||!s.elements.length||s.elements.length>140)throw Error('Python source identity changed.');
  const ids=new Set<string>();
  const elements=s.elements.map((e:CanvasElement,j:number)=>{
   if(!e||e.id!==src.id+'-py-'+j||ids.has(e.id)||!['heading','body','shape','image'].includes(e.type)||typeof e.label!=='string'||!COLOR.test(e.color)||![e.x,e.y,e.width,e.height,e.opacity,e.fontSize,e.zIndex].every(Number.isFinite)||e.width<=0||e.height<=0||e.width>100||e.height>100||e.x<-.01||e.y<-.01||e.x+e.width>100.01||e.y+e.height>100.01||e.opacity<0||e.opacity>1||e.animation!=='none'||e.delay!==0||typeof e.text!=='undefined'&&typeof e.text!=='string')throw Error('Python composer returned invalid editable geometry.');
   // Python can create original, flat, editable native path geometry.
   // A vector document is not footage, does not load an external URL,
   // and uses the existing VectorForge edit/export/render implementation.
   if(e.vectorForge){
    if(e.type!=='image'||e.reservedMedia||e.imageUrl||e.mediaKind||e.vectorForge.paths.length>64)throw Error('Python composer returned invalid native graphics.');
    validateVector(e.vectorForge);
   }else if(e.imageUrl||e.mediaKind||e.type==='image'&&(!e.reservedMedia||!['image','svg','video'].includes(e.reservedMedia.kind)||typeof e.reservedMedia.sourceText!=='string'||typeof e.reservedMedia.subject!=='string'||!src.caption.toLowerCase().includes(e.reservedMedia.sourceText.toLowerCase())))throw Error('Python composer returned unverified media.');
   ids.add(e.id);
   return {...e,...(e.motionTracks?{motionTracks:normalizeTracks(e.motionTracks)}:{})};
  });
  return {id:s.id,title:src.caption.slice(0,45),duration:src.duration,caption:src.caption,elements,backgroundType:'solid',backgroundColor:s.backgroundColor,motionDraft:'python-editorial',transition:'cut',...(span?{captionWindow:span.captionWindow}:{}),...(analysis.visualSceneSpans?.[i]?{captionRows:analysis.visualSceneSpans[i].captionRows}:{})} satisfies Scene;
 });
}

import {validRouteReveal} from './routeReveal';
import type {AspectRatio, CanvasElement, Scene} from '../types/studio';
import type {PulseCutAnalysisResult} from './voiceoverEngine';
import type {SubtitleCue} from './subtitles';
import {cueSceneSpans} from './subtitles';
import {verifiedCueWords} from './semanticVisualBeats';
import {buildPulseSourceGraph} from './pulseSourceGraph';
import type {ScriptBeat} from './scriptToScene';
import {normalizeTracks} from './motionComposer';
import {normalizeTypeMotion,typeMotionSettledTime} from './typeMotion';
import {validateVector} from './vectorDocument';
import {validDocumentaryBinding,type DocumentaryLocalAsset} from './documentaryMediaInput';

export const PYTHON_MOTION_VERSION='pulse-python-motion/1';
export type PythonVideoStyle='explainer'|'deep-dive'|'documentary';
/** Preserve independently asserted clauses in a mixed spoken scene. This
 * does not change the shared source graph or other engines. Exact source
 * offsets and IDs remain tied to the original caption clock. */
function directorSourceGraph(caption:string){
 const original=buildPulseSourceGraph(caption);
 const ranges:{start:number,end:number}[]=[];let start=0;
 for(const match of caption.matchAll(/[;.!?।]|\b(?:but|however|whereas|even though)\b/giu)){
  if(match.index!>start)ranges.push({start,end:match.index!});start=match.index!+match[0].length;
 }
 if(start<caption.length)ranges.push({start,end:caption.length});
 const clauses:{start:number,end:number}[]=[];
 for(const r of ranges){
  let cursor=r.start;
  for(const comma of caption.slice(r.start,r.end).matchAll(/,|\b(?:and|while)\b/giu)){
   const i=r.start+comma.index!;
   const a=buildPulseSourceGraph(caption.slice(cursor,i)),b=buildPulseSourceGraph(caption.slice(i+comma[0].length,r.end));
   // A comma is an editorial boundary only if both sides carry a
   // complete asserted actor/action, rather than timing or setting.
   if(a.actions.some(x=>x.asserted&&x.actorId)&&b.actions.some(x=>x.asserted&&x.actorId)){clauses.push({start:cursor,end:i});cursor=i+comma[0].length;}
  }
  if(cursor<r.end)clauses.push({start:cursor,end:r.end});
 }
 const nodes:typeof original.nodes=[],actions:typeof original.actions=[],edges:typeof original.edges=[];
 for(const [i,r] of clauses.entries()){
  const g=buildPulseSourceGraph(caption.slice(r.start,r.end)),id=(v:string)=>`director-${i}-${v}`;
  nodes.push(...g.nodes.map(n=>({...n,id:id(n.id),start:n.start+r.start,end:n.end+r.start,headStart:n.headStart+r.start,headEnd:n.headEnd+r.start})));
  actions.push(...g.actions.map(a=>({...a,start:a.start+r.start,end:a.end+r.start,actorId:a.actorId?id(a.actorId):null,patientId:a.patientId?id(a.patientId):null})));
  edges.push(...g.edges.map(e=>({...e,from:id(e.from),to:id(e.to),start:e.start+r.start,end:e.end+r.start})));
 }
 return {language:original.language,asserted:actions.some(a=>a.asserted)||edges.some(e=>e.asserted),nodes:nodes.slice(0,24),actions:actions.slice(0,16),edges:edges.slice(0,32)};
}

/** Only bounded source text, cue rows and acoustic timings leave the browser
 * in hosted mode. No audio, media blob/URL, account or project data. */
export async function generatePythonMotionScenes(analysis:PulseCutAnalysisResult,cues:readonly SubtitleCue[],ratio:AspectRatio,signal:AbortSignal,style:PythonVideoStyle='explainer',assets:readonly DocumentaryLocalAsset[]=[]):Promise<Scene[]>{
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
  const graph=buildPulseSourceGraph(caption);
  // Default Scene Director receives the complete bounded source syntax
  // graph. Exact offsets/participant IDs survive transport instead of
  // reducing relationships to a list of keyword-like noun phrases.
  const sourceGraph=style==='explainer'?directorSourceGraph(caption):undefined;
  return {id:'python-motion-'+id+'-'+i,caption,duration:length,startSec,hasSrt:!!cues.length,...(sourceGraph?{sourceGraph}:{}),rows:rows.map(r=>({text:r.text,startSec:Math.max(0,r.startSec),endSec:Math.min(length,r.endSec),...('wordTimes' in r&&r.wordTimes?{wordTimes:r.wordTimes}:{})})),
   beats:analysis.beats.filter(b=>b.timeSec>=startSec&&b.timeSec<elapsed&&b.strength>=.24).map(b=>b.timeSec-startSec).slice(0,120),
   pauses:analysis.pauses.filter(p=>p.endSec>startSec&&p.startSec<elapsed).map(p=>[Math.max(0,p.startSec-startSec),Math.min(length,p.endSec-startSec)]).slice(0,80),
   cadence:bp.cadenceRate,energy:bp.avgEnergy,claims:graph.nodes.slice(0,12).map(c=>({text:c.text,subject:null,role:c.role})),action:graph.actions[0]?.lemma??null};
 });
 return requestPythonScenes(segments,ratio,duration,signal,spans,analysis.visualSceneSpans,style,assets);
}
export async function generatePythonScriptScenes(beats:readonly ScriptBeat[],ratio:AspectRatio,signal:AbortSignal):Promise<Scene[]>{
 if(!beats.length||beats.length>240||beats.some(b=>!b.text.trim()||!Number.isFinite(b.duration)||b.duration<1||b.duration>12))throw Error('Each storyboard scene needs narration and a duration of 1–12 seconds; split scripts above 240 scenes.');
 const id=crypto.randomUUID();let duration=0;
 const segments=beats.map((b,i)=>{
  const startSec=duration;duration+=b.duration;const caption=b.text.trim(),graph=buildPulseSourceGraph(caption);
  return {id:'python-motion-'+id+'-'+i,caption,duration:b.duration,startSec,hasSrt:false,sourceGraph:directorSourceGraph(caption),rows:[{text:caption,startSec:0,endSec:b.duration}],beats:[],pauses:[],cadence:caption.split(/\s+/).length/b.duration,energy:0,claims:graph.nodes.slice(0,12).map(c=>({text:c.text,subject:null,role:c.role})),action:graph.actions[0]?.lemma??null};
 });
 return requestPythonScenes(segments,ratio,duration,signal);
}
async function requestPythonScenes(segments:readonly {id:string;caption:string;duration:number}[],ratio:AspectRatio,duration:number,signal:AbortSignal,spans?:ReturnType<typeof cueSceneSpans>,visualSpans?:PulseCutAnalysisResult['visualSceneSpans'],style:PythonVideoStyle='explainer',assets:readonly DocumentaryLocalAsset[]=[]):Promise<Scene[]>{
 signal.throwIfAborted();
 const payload={version:PYTHON_MOTION_VERSION,aspect:ratio,duration,segments,...(style!=='explainer'?{style}:{}),...(style==='documentary'?{documentaryAssets:assets.map(a=>a.descriptor)}:{})};
 let body=JSON.stringify(payload);const size=(v:string)=>new TextEncoder().encode(v).length;
 if(style==='explainer'&&size(body)>384*1024){const legacy=segments.map(s=>{const {sourceGraph:_graph,...rest}=s as typeof s&{sourceGraph?:unknown};return rest;});body=JSON.stringify({...payload,segments:legacy});}
 if(size(body)>384*1024)throw Error('Motion source is too large. Use fewer documentary media items or shorter narration.');
 const response=await fetch('/motion-compose',{method:'POST',headers:{'content-type':'application/json','accept':'application/json'},body,signal:AbortSignal.any([signal,AbortSignal.timeout(60000)]),cache:'no-store'});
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
   const replacement=e.reservedMedia;
   if(replacement&&(e.type!=='image'||!['image','svg','video'].includes(replacement.kind)||typeof replacement.sourceText!=='string'||!replacement.sourceText.trim()||typeof replacement.subject!=='string'||!replacement.subject.trim()||!src.caption.toLowerCase().includes(replacement.sourceText.toLowerCase())))throw Error('Python composer returned invalid source replacement metadata.');
   if(e.vectorForge){
    if(e.type!=='image'||e.imageUrl||e.mediaKind||e.vectorForge.paths.length>64)throw Error('Python composer returned invalid native graphics.');
    validateVector(e.vectorForge);
    if(e.routeReveal!==undefined&&(style!=='explainer'||!validRouteReveal(e.vectorForge,e.routeReveal)))throw Error('Invalid source route reveal.');
   }else if(e.imageUrl||e.mediaKind||e.type==='image'&&!replacement)throw Error('Python composer returned unverified media.');
   if(e.routeReveal!==undefined&&!e.vectorForge)throw Error('Missing native route geometry.');
   if(e.textAlign!==undefined&&!['left','center','right'].includes(e.textAlign))throw Error('Python composer returned invalid text alignment.');
   const typeMotion=e.typeMotion?normalizeTypeMotion(e.typeMotion):undefined;
   if(e.typeMotion&&(!typeMotion||!['heading','body'].includes(e.type)||typeMotionSettledTime(e.text??'',typeMotion)>s.duration+.004))throw Error('Python composer returned invalid source type timing.');
   let localMedia:Partial<CanvasElement>={};
   const binding=(e as CanvasElement & {documentaryMedia?:unknown}).documentaryMedia;
   if(binding!==undefined){
    if(style!=='documentary'||!replacement||e.vectorForge||!validDocumentaryBinding(binding,assets,s.duration))throw Error('Unverified documentary media binding.');
    const asset=assets.find(a=>a.descriptor.assetId===binding.assetId)!;localMedia={imageUrl:asset.url,mediaKind:binding.kind};
   }
   ids.add(e.id);
   return {...e,...localMedia,...(e.motionTracks?{motionTracks:normalizeTracks(e.motionTracks)}:{}),...(typeMotion?{typeMotion}:{})};
  });
  if(style==='documentary')for(const element of elements){
   const marker=(element as CanvasElement&{documentaryAnnotation?:{assetId:string;carrierId:string;kind:string;reveal?:{startSec:number;endSec:number;direction:string}}}).documentaryAnnotation;
   if(marker){const carrier=elements.find(e=>e.id===marker.carrierId);const binding=(carrier as (CanvasElement&{documentaryMedia?:{assetId:string}})|undefined)?.documentaryMedia;if(!binding||binding.assetId!==marker.assetId||!['ocr','tracked','rim'].includes(marker.kind))throw Error('Invalid documentary annotation source.');const r=marker.reveal;if(r&&(![r.startSec,r.endSec].every(Number.isFinite)||r.startSec<0||r.endSec<=r.startSec||r.endSec>s.duration+.004||!['ltr','rtl'].includes(r.direction)))throw Error('Invalid documentary highlight timing.');}
  }
  const transition=style==='documentary'?s.transition??'cut':'cut';
  const bridgeDuration=s.transitionDuration;
  if(style==='documentary'&&(!['cut','zoom','dissolve','wipe'].includes(transition)||transition!=='cut'&&(!Number.isFinite(bridgeDuration)||bridgeDuration!<.2||bridgeDuration!>Math.min(1.5,s.duration*.45)+.004)))throw Error('Invalid documentary bridge timing.');
  return {id:s.id,title:src.caption.slice(0,45),duration:src.duration,caption:src.caption,elements,backgroundType:'solid',backgroundColor:s.backgroundColor,motionDraft:'python-editorial',transition,...(transition!=='cut'?{transitionDuration:bridgeDuration,transitionSource:'smart' as const,...(transition==='wipe'?{transitionReason:'Documentary evidence surface reveal'}:{})}:{}),...(span?{captionWindow:span.captionWindow}:{}),...(visualSpans?.[i]?{captionRows:visualSpans[i].captionRows}:{})} satisfies Scene;
 });
}

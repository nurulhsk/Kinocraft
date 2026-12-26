import {buildPulseSourceGraph} from './pulseSourceGraph';
import type {CanvasElement,Scene} from '../types/studio';
import {editorialIsNegated,editorialWords} from './editorialLanguage';
import {resolveSemanticLayerWindow,type SemanticTimingInput} from './semanticVisualBeats';
import type {SubtitleCue} from './subtitles';
import {normalizeTracks,type MotionTracks} from './motionComposer';

/**
 * Native progressive object reveal: inspired by OpenMotion's story/hold
 * separation and Video Shotcraft's staged, eased arrivals. No upstream
 * footage, audio, code, or template runtime is required.
 *
 * Explicit ordered narration is the contract: "first X, then Y, finally Z".
 * Each item must already exist as its own native editable object group.
 * All parts travel together (same window and displacement), not one loose
 * wheel or label at a time. Source word time is estimated for script input,
 * never presented as a measured transcription. Non-sequential, uncertain,
 * missing/ambiguous, authored or already animated content is untouched.
 */
const MARKERS=/\b(?:first|next|then|finally)\b|(?:প্রথমে|তারপর|এরপর|সবশেষে|শেষে)(?![\p{L}\p{M}])|(?:पहले|फिर|उसके बाद|अंत में|आखिर में)(?![\p{L}\p{M}])/giu;
const protectedPart=(e:CanvasElement)=>!!(e.hidden||e.locked||e.manualEdit||e.manualAdded||e.agentEdited||e.manualFields?.length||e.layerLink||e.motionTracks||e.physicsMotion||e.depthMotion||e.particleForge||e.fullBleed||e.typeMotion||e.dataMotion||e.geoMotion||e.sceneParts?.length||e.soundFx?.enabled||e.exitAnimation&&e.exitAnimation!=='none');
const finite=(n:number)=>Number.isFinite(n);
const round=(n:number)=>Math.round(n*1e6)/1e6;
function groupPlan(sc:Scene,sceneStart:number,recorded:boolean,input:SemanticTimingInput) {
 if(sc.manualAdded||sc.manualFields?.includes('elements')||!finite(sc.duration)||sc.duration<2||editorialIsNegated(sc.caption)||/[?？]/u.test(sc.caption))return;
 const markers=[...sc.caption.matchAll(MARKERS)];
 if(markers.length<2||markers.length>6)return;
 // Require explicitly declared ordering at the start, not an incidental
 // "then" in a physical description or an unrelated sentence.
 if((markers[0].index??-1)>3||! /^(?:first|প্রথমে|पहले)$/iu.test(markers[0][0]))return;
 const groups=new Map<string,CanvasElement[]>();
 for(const e of sc.elements){const id=e.semanticVisualObject?.groupId;if(id)groups.set(id,[...(groups.get(id)??[]),e]);}
 if(groups.size!==markers.length)return;
 const plans:{parts:CanvasElement[];start:number;end:number;timing:NonNullable<CanvasElement['semanticVisualTiming']>;offset:number}[]=[];
 // Match each source span to a unique original finalized caption row.
 // A merged caption is accepted only when its exact row text and valid,
 // ordered local clocks reconstruct the source. Never interpolate across
 // gaps between subtitle rows or reuse a synthetic merged word clock.
 const rows=recorded?sc.captionRows:undefined;
 if(recorded&&(!rows?.length||rows.map(r=>r.text).join(' ')!==sc.caption||
   rows.some((r,i)=>!r.text.trim()||!finite(r.startSec)||!finite(r.endSec)||r.startSec<0||r.endSec<=r.startSec||r.endSec>sc.duration+.001||
     (i>0&&r.startSec<rows[i-1].endSec-.001))))return;
 let position=0;
 const sourceRows=rows?.map(row=>{
  const start=position;position+=row.text.length+1;
  return {start,end:start+row.text.length,cue:{text:row.text,startSec:sceneStart+row.startSec,endSec:sceneStart+row.endSec,wordTimes:row.wordTimes?.map(w=>({...w,startSec:sceneStart+w.startSec,endSec:sceneStart+w.endSec}))} satisfies SubtitleCue};
 });
 const scriptCue:SubtitleCue={text:sc.caption,startSec:sceneStart+(sc.captionWindow?.startSec??0),endSec:sceneStart+(sc.captionWindow?.endSec??sc.duration)};
 if(!recorded&&(scriptCue.startSec<sceneStart||scriptCue.endSec>sceneStart+sc.duration+.001))return;
 for(const parts of groups.values()){
  if(parts.some(protectedPart)||parts.some(p=>!p.vectorGraphic&&!p.vectorForge)||new Set(parts.map(p=>p.id)).size!==parts.length)return;
  const primaries=parts.filter(p=>p.semanticVisualObject?.role==='primary');if(primaries.length!==1)return;
  const primary=primaries[0],m=primary.semanticVisualObject!,a=primary.semanticVisualAnchor;
  if(!a||a.role!=='subject'||a.sourceText!==m.sourceText||!Number.isInteger(m.sourceIndex)||sc.caption.slice(m.sourceIndex,m.sourceIndex+m.sourceText.length)!==m.sourceText)return;
  if(parts.some(p=>p.semanticVisualObject?.sourceIndex!==m.sourceIndex||p.semanticVisualObject?.sourceText!==m.sourceText))return;
  const query=editorialWords(m.sourceText),words=editorialWords(sc.caption);
  if(!query.length||words.filter((_,i)=>query.every((w,j)=>words[i+j]===w)).length!==1)return;
  let markerIndex=-1;
  for(let i=0;i<markers.length;i++)if((markers[i].index??0)<m.sourceIndex)markerIndex=i;
  if(markerIndex<0)return;
  const owner=sourceRows?.filter(row=>m.sourceIndex>=row.start&&m.sourceIndex+m.sourceText.length<=row.end);
  if(recorded&&owner?.length!==1)return;
  const cue=recorded?owner![0].cue:scriptCue;
  const timing=resolveSemanticLayerWindow(cue,{sourceText:m.sourceText,role:'subject'},input);
  if(!timing||!(timing.basis==='cue-estimated'||recorded&&timing.basis==='word'))return;
  if(recorded){
    // Trust neither a fabricated timestamp nor a stale annotation. Verify
    // every component against the original finalized cue clock.
    const same=(t:CanvasElement['semanticVisualTiming'])=>!!t&&t.basis===timing.basis&&Math.abs(t.sourceStartSec-timing.sourceStartSec)<.003&&Math.abs(t.sourceEndSec-timing.sourceEndSec)<.003;
    if(parts.some(p=>!same(p.semanticVisualTiming)))return;
  }
  const windows=parts.map(p=>p.clipWindow??{start:0,end:sc.duration});
  if(windows.some(w=>!finite(w.start)||!finite(w.end)||w.start<0||w.end>sc.duration+.001||w.end<=w.start)||windows.some(w=>Math.abs(w.end-windows[0].end)>.001))return;
  if(recorded&&windows.some(w=>Math.abs(w.start-(timing.sourceStartSec-sceneStart))>.003))return;
  const start=recorded?windows[0].start:round(Math.max(timing.sourceStartSec-sceneStart,...windows.map(w=>w.start))),end=Math.min(sc.duration,windows[0].end);
  // A half-second fully settled final read takes priority over animation.
  if(end-start<.75)return;
  const left=Math.min(...parts.map(p=>p.x)),right=Math.max(...parts.map(p=>p.x+p.width));
  if(parts.some(p=>![p.x,p.y,p.width,p.height,p.opacity].every(finite)||p.width<=0||p.height<=0||p.opacity<=0||p.opacity>1)||left<1||right>99)return;
  const fromLeft=Math.min(4,left-1),fromRight=Math.min(4,99-right);
  const offset=fromLeft>=1?-fromLeft:fromRight>=1?fromRight:0;
  if(!offset)return;
  plans[markerIndex]={parts,start,end,timing,offset};
 }
 if(plans.length!==markers.length||Array.from({length:markers.length},(_,i)=>plans[i]).some(p=>!p))return;
 // Preserve the earlier items as a settled visual comparison. Never cut
 // their existing image content or overlap the next entrance clock.
 if(plans.some((p,i)=>i>0&&p.start-plans[i-1].start<.38))return;
 return plans.map((p,i)=>({...p,motion:Math.min(.38,p.end-p.start-.5,(plans[i+1]?.start??p.end)-p.start-.08)}));
}
function applySequentialShots(scenes:readonly Scene[],recorded:boolean,input:SemanticTimingInput):{scenes:Scene[];reveals:number} {
 let sceneStart=0,reveals=0;
 const result=scenes.map(sc=>{
  const at=sceneStart;sceneStart+=sc.duration;
  const plans=groupPlan(sc,at,recorded,input);if(!plans||plans.some(p=>p.motion<.19))return sc;
  const replacements=new Map<string,CanvasElement>();
  for(const p of plans){
   const span=p.end-p.start,land=p.motion/span;
   for(const e of p.parts){
    const tracks:MotionTracks=normalizeTracks({x:[{at:0,value:e.x+p.offset,easing:'smooth'},{at:land,value:e.x,easing:'hold'},{at:1,value:e.x,easing:'hold'}],opacity:[{at:0,value:0,easing:'smooth'},{at:land,value:e.opacity,easing:'hold'},{at:1,value:e.opacity,easing:'hold'}]});
    replacements.set(e.id,{...e,clipWindow:{start:p.start,end:p.end},semanticVisualTiming:p.timing,delay:0,animation:'none',animDuration:0,loopAnimation:'none',motionTracks:tracks});
   }
   reveals++;
  }
  return {...sc,elements:sc.elements.map(e=>replacements.get(e.id)??e)};
 });
 return {scenes:result,reveals};
}

export function applyPulseSequentialScriptShots(scenes:readonly Scene[]):{scenes:Scene[];reveals:number}{return applySequentialShots(scenes,false,{});}
/** Advance ordered native groups using the FINAL original voiceover cue/word clock. */
export function applyPulseSequentialVoiceoverShots(scenes:readonly Scene[],input:SemanticTimingInput={}):{scenes:Scene[];reveals:number}{return applySequentialShots(scenes,true,input);}

/** Source-role introduction over the existing OpenMotion/Shotcraft
 * reveal clock. Ordinary actor→patient/instrument narration can earn
 * one coordinated arrival without the old "first/then" magic words.
 * Existing explicit sequence, physical and authored tracks retain
 * priority. A still background never enters here; source actor motion
 * is preserved and a held prop does not slide away from the hand. */
export function applyPulseSourceRoleReveals(scenes:readonly Scene[],input:SemanticTimingInput={}):{scenes:Scene[];reveals:number}{
 let absolute=0,reveals=0;
 const result=scenes.map(scene=>{
  const sceneStart=absolute;absolute+=scene.duration;
  if(scene.manualAdded||scene.manualFields?.includes('elements')||editorialIsNegated(scene.caption)||/[?？]/u.test(scene.caption))return scene;
  const graph=buildPulseSourceGraph(scene.caption);
  if(!graph.asserted||!graph.actions.some(a=>a.asserted&&a.actorId&&a.patientId))return scene;
  const actual=scene.elements.filter(e=>!e.hidden&&e.semanticVisualObject?.role==='primary');
  const hasActor=graph.nodes.some(n=>n.role==='actor'&&actual.some(e=>{const o=e.semanticVisualObject!;return o.sourceIndex>=n.start&&o.sourceIndex+o.sourceText.length<=n.end;}));
  if(!hasActor)return scene;
  const replacements=new Map<string,CanvasElement>();
  for(const actor of actual){
   const object=actor.semanticVisualObject!;
   const node=graph.nodes.find(n=>(n.role==='patient'||n.role==='instrument')&&object.sourceIndex>=n.start&&object.sourceIndex+object.sourceText.length<=n.end);
   if(!node||node.confidence!=='syntax')continue;
   const parts=scene.elements.filter(e=>e.semanticVisualObject?.groupId===object.groupId);
   if(parts.some(e=>e.hidden||e.locked||e.manualAdded||e.manualEdit||e.agentEdited||e.manualFields?.length||e.layerLink||e.physicsMotion||e.depthMotion||e.particleForge||e.typeMotion||e.dataMotion||e.geoMotion||e.fullBleed||e.sceneParts?.length||e.motionTracks?.opacity?.length||e.exitAnimation&&e.exitAnimation!=='none'||!e.vectorGraphic))continue;
   const clip=actor.clipWindow,timing=actor.semanticVisualTiming;
   if(!clip||!timing||(timing.basis!=='word'&&timing.basis!=='cue-estimated')||clip.start<.18||clip.end-clip.start<.7||parts.some(e=>!e.clipWindow||Math.abs(e.clipWindow.start-clip.start)>.003||Math.abs(e.clipWindow.end-clip.end)>.003||!e.semanticVisualTiming||Math.abs(e.semanticVisualTiming.sourceStartSec-timing.sourceStartSec)>.003))continue;
   const rows=scene.captionRows?.filter(r=>r.text.includes(object.sourceText));
   if(scene.captionRows?.length){
    if(rows?.length!==1)continue;
    const r=rows[0],verified=resolveSemanticLayerWindow({text:r.text,startSec:sceneStart+r.startSec,endSec:sceneStart+r.endSec,wordTimes:r.wordTimes?.map(w=>({...w,startSec:sceneStart+w.startSec,endSec:sceneStart+w.endSec}))},{sourceText:object.sourceText,role:'subject'},input);
    if(!verified||Math.abs(verified.sourceStartSec-timing.sourceStartSec)>.003||verified.basis!==timing.basis)continue;
   }
   const span=clip.end-clip.start,land=Math.min(.32,span-.52)/span;if(land<=0)continue;
   for(const e of parts){
    const opacity=[{at:0,value:0,easing:'smooth' as const},{at:land,value:e.opacity,easing:'hold' as const},{at:1,value:e.opacity,easing:'hold' as const}];
    replacements.set(e.id,{...e,animation:'none',delay:0,animDuration:0,loopAnimation:'none',motionTracks:normalizeTracks({...e.motionTracks,opacity})});
   }
   reveals++;
  }
  return replacements.size?{...scene,elements:scene.elements.map(e=>replacements.get(e.id)??e)}:scene;
 });
 return {scenes:result,reveals};
}

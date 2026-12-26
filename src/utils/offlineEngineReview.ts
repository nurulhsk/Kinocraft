import {PULSE_OWNERS,PULSE_OPERATION_IDS,ownerOf,resolvePulseOperation,type PulseOwner,type PulseOperation} from './pulseOperationOwnership';
import type { CanvasElement, Scene } from '../types/studio';
import { predict } from '../../model/editorialRanker.mjs';
import { editorialContext, offlineLayerRoute, offlineLayerEvidenceMatches, offlineEnvironmentRoles, offlineElementRole, offlineLayerHasVisibleGeometry, type OfflineRoute } from './offlineIntelligence';

/** One actual fitted model, shared by PulseCut operation drafts. The v0.1 weights
 * learn editorial route/motion/pace only: no pretense of learned color,
 * asset licensing, caption transcription or vector drawing. Operation-specific
 * guardrails are explicit deterministic checks. Unqualified model advice
 * remains advisory; nothing outside the real engine draft is synthesized. */
export const OFFLINE_ENGINE_IDS=PULSE_OWNERS;
export const OFFLINE_OPERATION_IDS=PULSE_OPERATION_IDS.filter(op=>op!=='music-source'&&op!=='foley-source');
export type OfflineEngineId=PulseOwner;
export interface OfflineDraftContext { previous?:string;next?:string;enableAutoFoley?:boolean }
export interface OfflineEngineReviewReport {
 engine:OfflineEngineId; operation:PulseOperation; sceneId:string; modelVersion:string; modelRoute:OfflineRoute|null;
 confidence:number; modelRouteAccepted:boolean; modelUsedForMutation:false;
 status:'accepted'|'corrected'|'abstained'; issues:string[]; corrections:string[];
}
export interface OfflineEngineReview {scene:Scene;report:OfflineEngineReviewReport}
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const protectedLayer=(e:CanvasElement)=>!!(e.hidden||e.locked||e.manualEdit||e.manualAdded||e.manualFields?.length||e.agentEdited);
const generated=(e:CanvasElement)=>/^(?:PulseCut |Director |Repo |Vector Forge \/)/.test(e.label);
const bounded=(x:number,min:number,max:number)=>Math.min(max,Math.max(min,x));
const identityFields=['id','caption','duration','captionWindow','captionRows'] as const;
function visibleGeometry(e:CanvasElement):boolean{
 return [e.x,e.y,e.width,e.height,e.opacity,e.delay].every(finite)&&e.width>0&&e.height>0&&e.opacity>=0&&e.opacity<=1&&e.delay>=0;
}
function visibleWindow(e:CanvasElement,s:Scene):boolean{
 const w=e.clipWindow??{start:0,end:s.duration};
 return finite(w.start)&&finite(w.end)&&w.start>=0&&w.end>w.start&&w.end<=s.duration+.001&&e.delay<w.end-w.start;
}
function restoreLayer(after:Scene,before:CanvasElement){
 const at=after.elements.findIndex(e=>e.id===before.id);
 if(at<0)after.elements.push(structuredClone(before));else after.elements[at]=structuredClone(before);
}
function restoreField(scene:Scene,before:Scene,key:keyof Scene){
 // Optional properties must be absent, not set to an invented value.
 const dst=scene as unknown as Record<string,unknown>;
 const src=before as unknown as Record<string,unknown>;
 if(Object.prototype.hasOwnProperty.call(src,key))dst[key]=structuredClone(src[key]);else delete dst[key];
}
/** Called immediately after the actual engine writes its candidate scene.
 * Do not call to fabricate missing engine output, nor review user editing. */
export function reviewOfflineEngineDraft(operationId:string,before:Scene,draft:Scene,context:OfflineDraftContext={}):OfflineEngineReview {
 const resolved=resolvePulseOperation(operationId);
 if(!resolved||resolved.operation==='music-source'||resolved.operation==='foley-source')throw Error('Not a scene review operation: '+operationId);
 const operation=resolved.operation;
 const report:OfflineEngineReviewReport={engine:ownerOf(operation),operation,sceneId:before.id,modelVersion:'unavailable',modelRoute:null,confidence:0,modelRouteAccepted:false,modelUsedForMutation:false,status:'accepted',issues:[],corrections:[]};
 const issue=(s:string)=>report.issues.push(s);
 const correction=(s:string)=>report.corrections.push(s);
 const realRoutes=[...new Set(draft.elements.filter(e=>!e.hidden&&e.opacity>.01&&visibleGeometry(e)&&visibleWindow(e,draft)).flatMap(e=>{
  const r=offlineLayerRoute(e);return r?[r]:[];
 }))];
 try{
  const p=predict(before.caption,{previous:context.previous,next:context.next,availableRoutes:realRoutes},before.duration);
  report.modelVersion=p.modelVersion;
  report.modelRoute=p.route.label;
  report.confidence=p.route.confidence;
  report.modelRouteAccepted=p.route.accepted&&p.route.label!==null&&realRoutes.includes(p.route.label);
 }catch{issue('Shared local model unavailable; engine guardrails remain deterministic.');}
 if(before.manualAdded){report.status='abstained';issue('Manually authored scene was not altered.');return {scene:before,report};}
 if(identityFields.some(k=>!same(before[k],draft[k]))){report.status='abstained';issue('Engine attempted to change narration identity or timing; entire draft rejected.');return {scene:before,report};}
 // Existing chart, map and procedural mechanism payloads are substantive,
 // not generic artwork. A vector/background stage must not hide them or
 // place an all-frame illustration over the actual literal evidence.
 if(operation==='vector-illustration'){
  const evidence=before.elements.filter(e=>!e.hidden&&e.opacity>.01&&visibleGeometry(e)&&visibleWindow(e,before)&&offlineLayerEvidenceMatches(e,before)&&['data','comparison','map','mechanism'].includes(offlineLayerRoute(e)??''));
  if(evidence.length&&evidence.some(e=>!same(e,draft.elements.find(x=>x.id===e.id)))||evidence.length&&draft.elements.some(e=>e.fullBleed&&!e.hidden&&!before.elements.some(x=>x.id===e.id))){
   report.status='corrected';correction('Preserved literal structured chart/map/mechanism instead of decorative vector replacement.');return {scene:before,report};
  }
 }
 const result=structuredClone(draft);
 // Restore every author override, even if an engine changed z-order or
 // deleted a locked/hidden layer. Never allow a second identical ID.
 for(const old of before.elements){if(protectedLayer(old)&&!same(old,result.elements.find(e=>e.id===old.id))){restoreLayer(result,old);correction(`Preserved authored layer ${old.id}`);}}
 for(const field of before.manualFields??[]){if(field!=='elements'&&Object.prototype.hasOwnProperty.call(before,field)&&!same((before as any)[field],(result as any)[field])){restoreField(result,before,field as keyof Scene);correction(`Preserved authored scene field ${field}`);}}
 const prior=new Map(before.elements.map(e=>[e.id,e]));
 const seen=new Set<string>();
 result.elements=result.elements.flatMap(e=>{
  const old=prior.get(e.id);
  if(!e.id||seen.has(e.id)){issue('Duplicate or empty layer identity');correction(`Discarded duplicate layer ${e.id}`);return [];}
  seen.add(e.id);
  if(old&&same(e,old))return [e];
  // If a layer is intentionally hidden, it may be retained for editing;
  // no recognition as visible output is claimed. Existing invalid user
  // content is preserved, not silently removed by review.
  if(e.hidden)return [e];
  let invalid=!visibleGeometry(e)||!visibleWindow(e,result);
  if(operation==='evidence'&&(e.dataMotion||e.geoMotion?.unit)&&!offlineLayerEvidenceMatches(e,result)){issue(`Literal evidence mismatch: ${e.id}`);invalid=true;}
  if(operation==='vector-illustration'&&(e.vectorForge||e.vectorGraphic)&&!offlineLayerHasVisibleGeometry(e)){issue(`Vector draft contains no visible non-degenerate geometry: ${e.id}`);invalid=true;}
  if(operation==='vector-illustration'&&offlineEnvironmentRoles(before.caption).length>=2&&e.fullBleed){issue(`Flattened environment draft not eligible: ${e.id}`);invalid=true;}
  if(invalid){issue(`Rejected invalid layer draft ${e.id}`);correction(`Restored or removed invalid engine change ${e.id}`);return old?[structuredClone(old)]:[];}
  if((operation==='layer-motion'||operation==='kinetic-type')&&generated(e)&&!protectedLayer(e)&&finite(e.animDuration)){
   const w=e.clipWindow??{start:0,end:result.duration};
   const span=w.end-w.start-e.delay;
   if(e.animDuration>span+.001){const animDuration=bounded(e.animDuration,0,span);correction(`Bounded entrance duration to visible clip: ${e.id}`);return [{...e,animDuration}];}
  }
  return [e];
 });
 if(operation==='camera-framing'&&!result.cameraMotion?.manual&&result.cameraMotion?.enabled){restoreField(result,before,'cameraMotion');correction('Preserved fixed own-background camera instead of auto whole-frame move.');}
 if(operation==='color-grade'&&before.colorGrade&&!same(before.colorGrade,result.colorGrade)){restoreField(result,before,'colorGrade');correction('Preserved existing color grade.');}
 if(operation==='audio-mix'&&!context.enableAutoFoley){
  for(const field of ['pulseAudioMix','bgmSectionGain'] as const){if(!same(before[field],result[field])){restoreField(result,before,field);correction(`Preserved ${field}; no automatic audio metadata.`);}}
  for(const e of result.elements){const old=prior.get(e.id);if(!same(old?.soundFx,e.soundFx)){if(old?.soundFx)e.soundFx=structuredClone(old.soundFx);else delete e.soundFx;correction(`Preserved prior sound settings for ${e.id}`);}}
 }
 if(operation==='vector-illustration'){
  const missing=offlineEnvironmentRoles(before.caption).filter(role=>!result.elements.some(e=>!e.hidden&&visibleGeometry(e)&&offlineElementRole(e)===role));
  if(missing.length&&offlineEnvironmentRoles(before.caption).length>=2)issue(`Independent environment objects still needed: ${missing.join(', ')}`);
 }
 // Learned route is advisory at this stage (never convert an evidence
 // engine payload to a guessed picture). Final editorial adapter may choose
 // among actual eligible routes using the same versioned model.
 if(!report.modelRouteAccepted&&editorialContext(before.caption).language==='other')issue('Model abstained; unsupported language or low-confidence route.');
 report.status=report.corrections.length?'corrected':report.issues.length?'abstained':'accepted';
 return {scene:result,report};
}

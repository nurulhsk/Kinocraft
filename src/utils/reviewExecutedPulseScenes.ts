import type {Scene,LibraryAsset,AspectRatio,VoiceoverTrackMeta} from '../types/studio';
import type {executePulsePlan} from './pulseExecution';
import type {LocalDirectorSession} from './localDirectorClient';
import {coordinateEngineReviews,type EngineReviewAdapter,type EngineReviewReport} from './engineLocalReviewProtocol';
import {prepareFinishingEngineReviews} from './finishingEngineLocalReview';
import {applyVectorFeedback} from './vectorLocalFeedback';
import {prepareMotionCameraReview,applyMotionCameraReview} from './motionCameraEngineReview';
import {prepareVisualEngineReviews,applyVisualEngineReview} from './visualEngineLocalReview';
import {prepareAudioCaptionEngineReview,applyAudioCaptionEngineReview} from './engineAudioCaptionLocalReview';
type Execution=ReturnType<typeof executePulsePlan>;
type Input={scenes:Scene[];original:Scene[];execution?:Execution;assets:readonly LibraryAsset[];aspectRatio:AspectRatio;voice:VoiceoverTrackMeta;manualAudioMaster:boolean;enableAutoFoley:boolean;session:LocalDirectorSession;signal:AbortSignal;progress:(s:string)=>void};
export async function reviewExecutedPulseScenes(input:Input){
 const {scenes,original,execution,session,signal}=input,adapters:EngineReviewAdapter<Scene[]>[]=[];
 const selection=execution?.engineSelection;
 const selected=(i:number)=>new Set<string>(selection?.[i]?.selected.map(x=>x.engine)??(!execution?['audio-engine','caption-studio']:[]));
 const wrap=(sceneId:string,apply:(scene:Scene)=>{scene:Scene;applied:boolean;reason:string})=>(all:Scene[])=>{
  const i=all.findIndex(s=>s.id===sceneId);if(i<0||all.filter(s=>s.id===sceneId).length!==1)return {value:all,applied:false,reason:'Scene identity unavailable'};
  const result=apply(all[i]);const value=all.slice();if(result.applied)value[i]=result.scene;return {value,applied:result.applied,reason:result.reason};
 };
 scenes.forEach((s,i)=>{
  const before=original.find(x=>x.id===s.id);if(!before)return;
  const needs=selected(i);adapters.push(...prepareFinishingEngineReviews(s,before,needs,i));
  if(execution){
   const motionLayerIds=s.elements.filter(e=>{const prev=before.elements.find(x=>x.id===e.id);return !e.locked&&!e.hidden&&!!prev&&!prev.locked&&!prev.motionTracks&&!prev.physicsMotion&&!prev.typeMotion&&JSON.stringify([prev.animation,prev.easing,prev.animDuration,prev.delay])!==JSON.stringify([e.animation,e.easing,e.animDuration,e.delay]);}).map(e=>e.id);
   const ownership={motionLayerIds,generatedCamera:!before.cameraMotion&&!!s.cameraMotion,generatedDepthLayerIds:s.elements.filter(e=>!e.locked&&e.depthMotion&&!before.elements.find(x=>x.id===e.id)?.depthMotion).map(e=>e.id)};
   for(const engine of ['motion-forge','camera-motion'] as const){if(!needs.has(engine))continue;const request=prepareMotionCameraReview(s,engine,engine+':'+i,ownership);if(request)adapters.push({request,apply:(all,reply)=>wrap(s.id,scene=>applyMotionCameraReview(scene,request,reply,ownership))(all)});}
   const visualInput={originalScene:before,sceneIndex:i,assets:input.assets,aspectRatio:input.aspectRatio,appliedLog:execution.appliedLog};
   for(const request of prepareVisualEngineReviews(s,visualInput))if(needs.has(request.engine))adapters.push({request,apply:(all,reply)=>wrap(s.id,scene=>applyVisualEngineReview(scene,request,reply,visualInput))(all)});
  }
 });
 const vector=execution?.vectorReviewPlan;
 if(vector)for(const request of vector.engineRequests){const i=scenes.findIndex(s=>s.id===request.sceneId);if(i<0||!selected(i).has('vector-forge'))continue;adapters.push({request,apply:(all,reply)=>{const r=applyVectorFeedback(all,vector,[reply],signal);return {value:r.applied?r.scenes:all,applied:r.applied>0,reason:r.applied?'Actual vector geometry corrected':'Vector geometry correction rejected'};}});}
 const opts={manualAudioMaster:input.manualAudioMaster,ownedCaptionIds:new Set(original.filter(s=>s.captionHighlightedWords===undefined).map(s=>s.id)),ownedFoleyIds:new Set(input.enableAutoFoley?original.filter(s=>s.elements.every(e=>e.soundFx===undefined)).map(s=>s.id):[]),ownedAudioIds:new Set(original.filter(s=>s.pulseAudioMix===undefined).map(s=>s.id))};
 const prep=prepareAudioCaptionEngineReview(scenes,input.voice,'pulse',opts);
 for(const request of prep.requests){const i=scenes.findIndex(s=>s.id===request.sceneId);if(i<0||!selected(i).has(request.engine))continue;adapters.push({request,apply:(all,reply)=>{const r=applyAudioCaptionEngineReview(all,prep.bindings,[reply],signal);return {value:r.applied.length?r.scenes:all,applied:r.applied.length>0,reason:r.applied.length?'Actual audio/caption parameter corrected':r.rejected[0]??'No validated parameter change'};}});}
 let applied=0,done=0;
 const result=await coordinateEngineReviews(scenes,adapters,requests=>session.review(requests),signal,row=>{done++;if(row.status==='applied')applied++;input.progress(`Local engine review ${done}/${adapters.length}, ${applied} validated corrections`);});
 const report:EngineReviewReport[]=[...result.reports];
 scenes.forEach((s,i)=>{if(execution){for(const engine of selected(i))if(!adapters.some(a=>a.request.sceneId===s.id&&a.request.engine===engine))report.push({engine,sceneId:s.id,requestId:engine+':'+i,status:'no-eligible-output',reason:'Selected engine has no reviewable owned intermediate output'});for(const row of selection?.[i]?.notNeeded??[])report.push({engine:row.engine,sceneId:s.id,requestId:row.engine+':'+i,status:'not-needed',reason:row.reason});}});
 return {scenes:result.value,reports:report};
}

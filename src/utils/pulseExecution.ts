import type {PulseOperationDispatch} from './pulseOperationOwnership';
import {revisePulseDesign} from './pulseRevision';
import {inspectPulseAudio} from './pulseAudioValidation';
import {planPulseEmotion} from './pulseEmotion';
import {inspectPulseDesign} from './pulseDesignValidation';
import {directPulseLayers} from './pulseLayerDirector';
import {inspectPulseQuality, type PulseQualityIssue} from './pulseQuality';
import {resolvePulseConflicts} from './pulseConflictResolution';
import {directPulseAudio} from './pulseAudioDirection';
import {orchestratePulse, type PulseStage} from './pulseOrchestration';
import {applyPulseOperations} from './pulseSceneApply';
import {reviewOfflineEngineDraft, type OfflineEngineReviewReport} from './offlineEngineReview';
/** Single entry point for generated scenes; manual editing never calls this. */
export function executePulsePlan(args: Parameters<typeof directPulseLayers>, enableAutoFoley:boolean, localDirection?: readonly unknown[] | null, ownOfflineReview=false) {
 const issues:PulseQualityIssue[]=[];const suppressed=new Set<string>();
 const stages:PulseStage[]=[
  {id:'visual-quality',after:[],run:s=>{const r=inspectPulseQuality(s);issues.push(...r.issues);return r.scenes;}},
  {id:'design-revision',after:['visual-quality'],run:s=>{const r=revisePulseDesign(s);issues.push(...r.corrected);return r.scenes;}},
  {id:'camera-arbitration',after:['design-revision'],run:s=>{const r=resolvePulseConflicts(s);r.suppressedCameraIds.forEach(id=>suppressed.add(id));return r.scenes;}},
 ];
 if(enableAutoFoley)stages.push({id:'foley',after:['camera-arbitration'],run:directPulseAudio});
 const reviews:OfflineEngineReviewReport[]=[];
 const initial=directPulseLayers(...args);
 // The actual selection/direct-layer stage executes before native plan
 // application. Review its draft here rather than fake an AssetVault call.
 const reviewed=ownOfflineReview?initial.map((scene,index)=>{
  const before=args[0].find(s=>s.id===scene.id)??args[0][index];
  if(!before)return scene;
  const result=reviewOfflineEngineDraft('asset-selection',before,scene,{previous:args[0][index-1]?.caption,next:args[0][index+1]?.caption});
  reviews.push(result.report);return result.scene;
 }):initial;
 const {scenes,completed}=orchestratePulse(reviewed,stages);
 // Engine decisions must land on the scenes, not just be reported:
 // applyPulseOperations plans from the scene captions, validates
 // the unified operation schedule and applies camera/motion/type/caption/vector/
 // documentary/evidence (and ChromaCraft autonomous grading, manual
 // grade = override) decisions to the generated scenes. Manual
 // editing / old projects never call this path, so their look and
 // layout cannot change.
 const applied=applyPulseOperations(scenes,undefined,args[4],undefined,ownOfflineReview?{enableAutoFoley}:undefined,args[2],args[1]);
 const operationTrace:PulseOperationDispatch[]=[...initial.map((_,segmentIndex)=>({engine:'pulsecut' as const,operation:'asset-selection' as const,segmentIndex,phase:'initial' as const})),...applied.dispatchTrace];
 const enginePlan=applied.plan;
 const engineReport=applied.report;
 // The same one PulseCut color decision used for assembly is returned; no duplicate grading plan.
 const chromaDecisions=applied.colorDecisions;
 return {scenes:applied.scenes,operationTrace,enginePlan,engineReport,offlineEngineReviews:[...reviews,...(applied.offlineReviews??[])],chromaDecisions,audioEmotion:planPulseEmotion(scenes),issues:[...issues,...inspectPulseDesign(scenes),...inspectPulseAudio(scenes)],suppressedCameraIds:[...suppressed],completedStages:['layer-direction',...completed,'final-diagnostics']};
}

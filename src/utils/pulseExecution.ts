import {assertPulseVisualIntent} from './pulseVisualIntent';
import {VECTOR_FORGE_ENABLED} from './vectorForgeSwitch';
import {prepareVectorFeedback} from './vectorLocalFeedback';
import {validPulseAudioMix} from './pulseAudioRuntime';
import {revisePulseDesign} from './pulseRevision';
import {inspectPulseAudio} from './pulseAudioValidation';
import {planPulseEmotion} from './pulseEmotion';
import {inspectPulseDesign} from './pulseDesignValidation';
import {directPulseLayers} from './pulseLayerDirector';
import {inspectPulseQuality, inspectFinalPulseQuality, type PulseQualityIssue} from './pulseQuality';
import {resolvePulseConflicts} from './pulseConflictResolution';
import {directPulseAudio} from './pulseAudioDirection';
import {orchestratePulse, type PulseStage} from './pulseOrchestration';
import {applyPulseEngineDecisions} from './pulseSceneApply';
import {applyCueMotionLayers} from './cueMotionLayers';
import {applyContentRichLayers} from './contentRichLayers';
import {applyPulseCutRhythm,cutRhythmScore} from './pulseCutRhythm';
import {repoCapabilitySummary} from './repoCapabilities';
import {decideAutonomousSequence, statsFromPalette} from './chromaAutonomous';
/** Single entry point for generated scenes; manual editing never calls this. */
import type {PulseEngineId, PulseEngineExecutor} from './pulseEngineContract';

export function executePulsePlan(args: Parameters<typeof directPulseLayers>, enableAutoFoley:boolean, localDirection?: readonly (import('./localDirector').LocalSceneDirection | null)[] | null, executors?: Record<PulseEngineId,PulseEngineExecutor>) {
 const issues:PulseQualityIssue[]=[];const suppressed=new Set<string>();
 const stages:PulseStage[]=[
  {id:'visual-quality',after:[],run:s=>{const r=inspectPulseQuality(s);issues.push(...r.issues);return r.scenes;}},
  {id:'design-revision',after:['visual-quality'],run:s=>{const r=revisePulseDesign(s);issues.push(...r.corrected);return r.scenes;}},
  {id:'camera-arbitration',after:['design-revision'],run:s=>{const r=resolvePulseConflicts(s);r.suppressedCameraIds.forEach(id=>suppressed.add(id));return r.scenes;}},
 ];
 const {scenes,completed}=orchestratePulse(directPulseLayers(...args),stages);
 // Engine decisions must land on the scenes, not just be reported:
 // applyPulseEngineDecisions plans from the scene captions, executes
 // the engine plan and applies camera/motion/type/caption/vector/
 // documentary/evidence (and ChromaCraft autonomous grading, manual
 // grade = override) decisions to the generated scenes. Manual
 // editing / old projects never call this path, so their look and
 // layout cannot change.
 const applied=applyPulseEngineDecisions(scenes,undefined,args[4],localDirection,{generatedInput:true,executors,approvedAssets:args[1],originalScenes:args[0]});
 for(const ins of applied.plan.instructions.filter(i=>i.engine==='audio-engine')){const entries=applied.report.filter(r=>r.instructionId===ins.id);if(entries.length!==ins.subTasks.length||entries.some(r=>r.status!=='done'))throw new Error('Audio engine preparation did not complete');const scene=applied.scenes[ins.segmentIndex];if(!scene||!validPulseAudioMix(ins.payload.mix))throw new Error('Invalid generated audio mix');scene.pulseAudioMix=structuredClone(ins.payload.mix);}
 // Cue-timed motion/layers/transitions (owner 2026-12-23, repo ideas):
 // staggered entrances, story route, foreground depth, varied earned
 // transitions, verify-and-retry gate. VectorForge remains OFF.
 const cueMotion=applyCueMotionLayers(applied.scenes);
 // Content-rich world replaces empty typography (owner verdict
 // 2026-12-23): layered place/subject/props/foreground per caption.
 const rich=applyContentRichLayers(cueMotion.scenes);
 // Editorial cut rhythm (owner verdict 2026-12-23: no emotion, still
 // after entry, 2-3 cuts in 73s): split long scenes into shots every
 // few seconds at caption boundaries, continuous camera/light motion.
 const rhythm=applyPulseCutRhythm(rich.scenes);
 applied.scenes.splice(0,applied.scenes.length,...rhythm.scenes);
 applied.applied.push(`cut-rhythm: ${rhythm.scenes.length} shots, ${rhythm.cuts} cuts, max ${Math.max(...rhythm.scenes.map(s=>s.duration)).toFixed(1)}s, score ${cutRhythmScore(rhythm.scenes)}; gate ${rhythm.issues.length?rhythm.issues.join('; '):'pass'}`);
 applied.applied.push(`content-world: score ${rich.score}; gate ${rich.issues.length?rich.issues.join('; '):'pass'}; layers/scene ${rich.scenes.map(s=>s.elements.filter(e=>!e.hidden&&e.label.startsWith('Content world /')).length).join(',')}`);
 applied.applied.push(repoCapabilitySummary(cueMotion.scenes));
 applied.applied.push(`cue-motion: transitions ${cueMotion.scenes.slice(1).map(s=>s.transition).join('/')}; layers/scene ${cueMotion.scenes.map(s=>s.elements.filter(e=>!e.hidden).length).join(',')}; gate ${cueMotion.issues.length?cueMotion.issues.join('; '):'pass'}${cueMotion.retried?' (retried gentler)':''}`);
 // Foley runs LAST, on the final visible layers (audit 2026-12-23):
 // scoring before applyPulseEngineDecisions put cues on AssetVault
 // layers the illustration pass then hid, and hidden cues never play.
 if(enableAutoFoley){
  applied.scenes.splice(0,applied.scenes.length,...directPulseAudio(applied.scenes));
  // Log honesty: a foley cue on a visible layer is an audio-engine
  // contribution, even when word-sync alone did not select it.
  applied.engineSelection.forEach((log,i)=>{
   const cue=applied.scenes[i]?.elements.find(e=>!e.hidden&&e.soundFx?.enabled);
   if(cue&&!log.selected.some(s=>s.engine==='audio-engine')){
    log.notNeeded=log.notNeeded.filter(s=>s.engine!=='audio-engine');
    log.selected.push({engine:'audio-engine',reason:`foley ${cue.soundFx!.preset} on visible layer "${cue.label}"`});
    log.engines=log.selected.map(s=>`${s.engine} (${s.reason})`);
    applied.applied.push(`scene ${i+1}: audio-engine foley ${cue.soundFx!.preset} on visible layer "${cue.label}"`);
   }
  });
 }
 const enginePlan=applied.plan;
 const engineReport=applied.report;
 // Kept for return-shape compatibility: the ChromaCraft autonomous
 // grade journey decided for these scenes, computed as before from
 // the engine plan's tone/arc/topic-shift and each scene's palette.
 const chromaDecisions=decideAutonomousSequence(enginePlan.decisions.map((d,i)=>({
  tone:d.tone, arc:d.arc, topicShift:d.topicShift,
  stats:scenes[i]?statsFromPalette(scenes[i].backgroundColor,scenes[i].elements.filter(e=>!e.hidden).map(e=>e.color)):undefined,
 })));
  // Only report unresolved issues against the actual post-engine,
  // post-Foley layers that will reach the project, never the discarded
  // pre-application snapshot. Earlier corrections are history only.
  const final=applied.scenes;
  const shotRequirements=final.map(sc=>applied.visualRequirements.find(r=>r.sceneId===sc.id||sc.id.startsWith(r.sceneId+'-shot'))).filter(Boolean) as typeof applied.visualRequirements;
 assertPulseVisualIntent(final,shotRequirements.length===final.length?shotRequirements.map((r,i)=>({...r,sceneId:final[i].id})):applied.visualRequirements);
  return {scenes:final,visualRequirements:applied.visualRequirements,vectorReviewPlan:VECTOR_FORGE_ENABLED&&localDirection?prepareVectorFeedback(final,applied.vectorReviewOwners,applied.vectorReviewDirections):undefined,enginePlan,engineReport,chromaDecisions,audioEmotion:planPulseEmotion(final),issues:[...issues.filter(issue=>issue.corrected),...inspectFinalPulseQuality(final),...inspectPulseDesign(final),...inspectPulseAudio(final)],suppressedCameraIds:[...suppressed],completedStages:['layer-direction',...completed,...(enableAutoFoley?['foley']:[]),'final-diagnostics'],
  // Per-engine proof log (audit 2026-12-23): which engines PulseCut
  // selected per scene, which it judged not needed and why, and every
  // change actually applied. Previously computed then discarded.
  appliedLog:applied.applied,engineSelection:applied.engineSelection};
}

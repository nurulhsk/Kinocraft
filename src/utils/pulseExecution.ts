import {revisePulseDesign} from './pulseRevision';
import {inspectPulseAudio} from './pulseAudioValidation';
import {planPulseEmotion} from './pulseEmotion';
import {inspectPulseDesign} from './pulseDesignValidation';
import {directPulseLayers} from './pulseLayerDirector';
import {inspectPulseQuality, type PulseQualityIssue} from './pulseQuality';
import {resolvePulseConflicts} from './pulseConflictResolution';
import {directPulseAudio} from './pulseAudioDirection';
import {orchestratePulse, type PulseStage} from './pulseOrchestration';
import {applyPulseEngineDecisions} from './pulseSceneApply';
import {decideAutonomousSequence, statsFromPalette} from './chromaAutonomous';
/** Single entry point for generated scenes; manual editing never calls this. */
export function executePulsePlan(args: Parameters<typeof directPulseLayers>, enableAutoFoley:boolean, localDirection?: readonly (import('./localDirector').LocalSceneDirection | null)[] | null) {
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
 const applied=applyPulseEngineDecisions(scenes,undefined,args[4],localDirection);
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
 return {scenes:applied.scenes,enginePlan,engineReport,chromaDecisions,audioEmotion:planPulseEmotion(scenes),issues:[...issues,...inspectPulseDesign(scenes),...inspectPulseAudio(scenes)],suppressedCameraIds:[...suppressed],completedStages:['layer-direction',...completed,...(enableAutoFoley?['foley']:[]),'final-diagnostics'],
  // Per-engine proof log (audit 2026-12-23): which engines PulseCut
  // selected per scene, which it judged not needed and why, and every
  // change actually applied. Previously computed then discarded.
  appliedLog:applied.applied,engineSelection:applied.engineSelection};
}

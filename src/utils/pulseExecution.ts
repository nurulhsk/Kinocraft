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
import {applyCueMotionLayers,scoreCueMotion} from './cueMotionLayers';
import {repoCapabilitySummary} from './repoCapabilities';
/** Single entry point for generated scenes; manual editing never calls this. */
export function executePulsePlan(args: Parameters<typeof directPulseLayers>, enableAutoFoley:boolean, localDirection?: readonly unknown[] | null) {
 const issues:PulseQualityIssue[]=[];const suppressed=new Set<string>();
 const stages:PulseStage[]=[
  {id:'visual-quality',after:[],run:s=>{const r=inspectPulseQuality(s);issues.push(...r.issues);return r.scenes;}},
  {id:'design-revision',after:['visual-quality'],run:s=>{const r=revisePulseDesign(s);issues.push(...r.corrected);return r.scenes;}},
  {id:'camera-arbitration',after:['design-revision'],run:s=>{const r=resolvePulseConflicts(s);r.suppressedCameraIds.forEach(id=>suppressed.add(id));return r.scenes;}},
 ];
 if(enableAutoFoley)stages.push({id:'foley',after:['camera-arbitration'],run:directPulseAudio});
 const {scenes,completed}=orchestratePulse(directPulseLayers(...args),stages);
 // Engine decisions must land on the scenes, not just be reported:
 // applyPulseEngineDecisions plans from the scene captions, executes
 // the engine plan and applies camera/motion/type/caption/vector/
 // documentary/evidence (and ChromaCraft autonomous grading, manual
 // grade = override) decisions to the generated scenes. Manual
 // editing / old projects never call this path, so their look and
 // layout cannot change.
 const applied=applyPulseEngineDecisions(scenes,undefined,args[4]);
 // 16-repo capabilities (owner 2026-12-23, only those links): cue
 // motion/transitions/storyboard/templates applied AFTER restored
 // earlier PulseCut scene building; scene count/captions/built
 // layers preserved. Quality gate: keep only if it beats baseline.
 const cueMotion=applyCueMotionLayers(applied.scenes);
 const cueKept=!cueMotion.issues.length&&scoreCueMotion(cueMotion.scenes)>scoreCueMotion(applied.scenes);
 if(cueKept)applied.scenes.splice(0,applied.scenes.length,...cueMotion.scenes);
 const repoIntegration=cueKept?repoCapabilitySummary(applied.scenes)+' | cue-motion transitions '+applied.scenes.slice(1).map(s=>s.transition).join('/'):'discarded: did not beat restored baseline';
 const enginePlan=applied.plan;
 const engineReport=applied.report;
 // Kept for return-shape compatibility: the ChromaCraft autonomous
 // grade journey decided for these scenes, computed as before from
 // the engine plan's tone/arc/topic-shift and each scene's palette.
 const chromaDecisions=decideAutonomousSequence(enginePlan.decisions.map((d,i)=>({
  tone:d.tone, arc:d.arc, topicShift:d.topicShift,
  stats:scenes[i]?statsFromPalette(scenes[i].backgroundColor,scenes[i].elements.filter(e=>!e.hidden).map(e=>e.color)):undefined,
 })));
 return {scenes:applied.scenes,repoIntegration,enginePlan,engineReport,chromaDecisions,audioEmotion:planPulseEmotion(scenes),issues:[...issues,...inspectPulseDesign(scenes),...inspectPulseAudio(scenes)],suppressedCameraIds:[...suppressed],completedStages:['layer-direction',...completed,'final-diagnostics']};
}

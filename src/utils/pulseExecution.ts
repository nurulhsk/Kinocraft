import {revisePulseDesign} from './pulseRevision';
import {inspectPulseAudio} from './pulseAudioValidation';
import {planPulseEmotion} from './pulseEmotion';
import {inspectPulseDesign} from './pulseDesignValidation';
import {directPulseLayers} from './pulseLayerDirector';
import {inspectPulseQuality, type PulseQualityIssue} from './pulseQuality';
import {resolvePulseConflicts} from './pulseConflictResolution';
import {directPulseAudio} from './pulseAudioDirection';
import {orchestratePulse, type PulseStage} from './pulseOrchestration';
import {planPulseEngineInstructions, executePulseEnginePlan} from './pulseEngineContract';
import {decideAutonomousSequence, statsFromPalette} from './chromaAutonomous';
/** Single entry point for generated scenes; manual editing never calls this. */
export function executePulsePlan(args: Parameters<typeof directPulseLayers>, enableAutoFoley:boolean) {
 const issues:PulseQualityIssue[]=[];const suppressed=new Set<string>();
 const stages:PulseStage[]=[
  {id:'visual-quality',after:[],run:s=>{const r=inspectPulseQuality(s);issues.push(...r.issues);return r.scenes;}},
  {id:'design-revision',after:['visual-quality'],run:s=>{const r=revisePulseDesign(s);issues.push(...r.corrected);return r.scenes;}},
  {id:'camera-arbitration',after:['design-revision'],run:s=>{const r=resolvePulseConflicts(s);r.suppressedCameraIds.forEach(id=>suppressed.add(id));return r.scenes;}},
 ];
 if(enableAutoFoley)stages.push({id:'foley',after:['camera-arbitration'],run:directPulseAudio});
 const {scenes,completed}=orchestratePulse(directPulseLayers(...args),stages);
 const enginePlan=planPulseEngineInstructions(scenes.map(s=>s.caption));
 const engineReport=executePulseEnginePlan(enginePlan,{scenes});
 // ChromaCraft autonomous grading (owner: autonomous system,
 // DaVinci-style, manual = override). PulseCut generation applies
 // the decided grade journey scene by scene with continuity; a
 // scene that already carries a grade (manual look or an explicit
 // disabled override) is never touched, and manual editing / old
 // projects never call this path, so their look cannot change.
 const chromaDecisions=decideAutonomousSequence(enginePlan.decisions.map((d,i)=>({
  tone:d.tone, arc:d.arc, topicShift:d.topicShift,
  stats:scenes[i]?statsFromPalette(scenes[i].backgroundColor,scenes[i].elements.filter(e=>!e.hidden).map(e=>e.color)):undefined,
 })));
 const gradedScenes=scenes.map((scene,i)=>scene.colorGrade||!chromaDecisions[i]?scene:{...scene,colorGrade:chromaDecisions[i].grade});
 return {scenes:gradedScenes,enginePlan,engineReport,chromaDecisions,audioEmotion:planPulseEmotion(scenes),issues:[...issues,...inspectPulseDesign(scenes),...inspectPulseAudio(scenes)],suppressedCameraIds:[...suppressed],completedStages:['layer-direction',...completed,'final-diagnostics']};
}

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
 return {scenes,enginePlan,engineReport,audioEmotion:planPulseEmotion(scenes),issues:[...issues,...inspectPulseDesign(scenes),...inspectPulseAudio(scenes)],suppressedCameraIds:[...suppressed],completedStages:['layer-direction',...completed,'final-diagnostics']};
}

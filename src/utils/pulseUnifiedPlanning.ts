import {directPulseScript,type PulseSourceClock} from './pulseSceneDirector';
import {analyzePulseScript} from './pulseAdvancedDirector';
import {planAutonomousAudioMix} from './audioEngineIntelligence';
import {planAutonomousMotion} from './motionForgeIntelligence';
import {planAutonomousCamera} from './cameraIntelligence';
import {planAutonomousCaptions} from './captionIntelligence';
import {planAutonomousType} from './typeIntelligence';
import {planAutonomousEvidence} from './evidenceIntelligence';
import {planAutonomousDocumentary} from './documentaryIntelligence';
import {planAutonomousSceneTemplate} from './sceneTemplateIntelligence';
import {planAutonomousAssets} from './assetVaultIntelligence';
import {literalAtmosphereCue} from './offlineMotionEngine';
import {analyzeTypographicScript,typographicEnginePlan} from './typographicStyle';

/** One PulseCut-owned decision context. The formerly separately named
 * planners are pure internal strategy helpers: one source clock, one
 * script decision array, and one shared brain, not independent engines.
 * The external vector, score and Foley producers receive decided input. */
export function planUnifiedPulseCut(captions:readonly string[],sourceClock?:readonly PulseSourceClock[],sourceDirected=false){
 const decisions=directPulseScript(captions,sourceClock,sourceDirected);
 const brain=analyzePulseScript(decisions),shared=brain.segments;
 const audioPlan=planAutonomousAudioMix(decisions,shared);
 const motionPlan=planAutonomousMotion(decisions,shared,decisions.map(d=>literalAtmosphereCue(d.caption)??null));
 const cameraPlan=planAutonomousCamera(decisions,shared);
 const captionPlan=planAutonomousCaptions(decisions,shared);
 const typePlan=planAutonomousType(decisions,shared);
 const evidencePlan=planAutonomousEvidence(decisions,shared);
 const documentaryPlan=planAutonomousDocumentary(decisions,shared);
 const sceneTemplatePlan=planAutonomousSceneTemplate(decisions,shared);
 const assetPlan=planAutonomousAssets(decisions,shared);
 const typoAnalysis=captions.length>=3?analyzeTypographicScript(captions):null;
 const typoPlans=typoAnalysis?.enabled?typographicEnginePlan(captions):null;
 return {decisions,brain,audioPlan,motionPlan,cameraPlan,captionPlan,typePlan,evidencePlan,documentaryPlan,sceneTemplatePlan,assetPlan,typoAnalysis,typoPlans};
}

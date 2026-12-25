// Frozen promotion gate for NEW, independently authored motion holdout.
// The existing v0.2 challenge is development error analysis only.
import fs from 'node:fs';import crypto from 'node:crypto';
import {predictMotion,strongMotionBaseline} from './motionRankerV03.mjs';
import {predict as oldV02,baselinePredict as baselineV02} from './editorialRanker.mjs';
import {MOTION_LABELS} from './motionFeaturesV03.mjs';
import MODEL from './motionWeightsV03.mjs';
const read=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8').trim().split('\n').map(JSON.parse);
const holdoutBytes=fs.readFileSync(new URL('motionIndependentHoldoutV03.jsonl',import.meta.url)),rows=holdoutBytes.toString('utf8').trim().split('\n').map(JSON.parse);
const prior=read('dataset.jsonl'),fresh=read('motionTrainingV03.jsonl'),oldHoldout=[...read('independentHoldoutV02.jsonl'),...read('motionRouteOnlyHoldoutV03.jsonl')];
const groups=new Set([...prior.map(r=>r.projectId),...fresh.map(r=>r.group),...oldHoldout.map(r=>r.group)]);
const texts=new Set([...prior,...fresh,...oldHoldout].map(r=>r.text.normalize('NFKC').toLowerCase().trim())),seen=new Set(),seenGroups=new Set();
for(const r of rows){
 const key=r.text.normalize('NFKC').toLowerCase().trim();const expected=r.expectedMotion??r.expected?.motion;
 if(groups.has(r.group)||seenGroups.has(r.group)||texts.has(key)||seen.has(key)||!MOTION_LABELS.includes(expected)||!r.route||!r.rationale||!['native-rig','editable-vector','structured-chart','structured-map','mechanism','authorized-photo','typography'].includes(r.candidateType))throw Error('Motion holdout leak/malformed '+r.group);
 seen.add(key);seenGroups.add(r.group);
}
if(rows.length!==45||['en','bn','hi'].some(lang=>rows.filter(r=>r.language===lang).length!==15))throw Error('Expected frozen 45-case motion holdout');
const v01=await import(process.argv[2]);
const scored=rows.map(r=>{
 const context={previous:r.previous,route:r.route,candidateType:r.candidateType,availableRoutes:[r.route]};const p=predictMotion(r.text,context,r.duration);
 return {...r,expectedMotion:r.expectedMotion??r.expected.motion,raw:p.label,confidence:p.confidence,candidateAccepted:p.candidateAccepted,baseline:strongMotionBaseline(r.text,context),
  v01Raw:v01.predict(r.text,context,r.duration).motion.label,v02Raw:oldV02(r.text,context,r.duration).motion.label,v02Baseline:baselineV02(r.text,context,r.duration).motion.label};
});
const labelEvidence={};let enabled=[];
for(const label of MOTION_LABELS){
 const accepted=scored.filter(r=>r.candidateAccepted&&r.raw===label),changed=accepted.filter(r=>r.raw!==r.baseline);
 const wins=changed.filter(r=>r.raw===r.expectedMotion&&r.baseline!==r.expectedMotion).length;
 const losses=changed.filter(r=>r.raw!==r.expectedMotion&&r.baseline===r.expectedMotion).length;
 const acceptedCorrect=accepted.filter(r=>r.raw===r.expectedMotion).length;
 const qualify=accepted.length>=3&&acceptedCorrect/accepted.length>=.8&&changed.length>=2&&wins>=2&&losses===0;
 labelEvidence[label]={accepted:accepted.length,acceptedCorrect,changed:changed.length,wins,losses,qualify};
 if(qualify)enabled.push(label);
}
const correct=(set,fn)=>set.filter(r=>fn(r)===r.expectedMotion).length;
const hybrid=r=>r.candidateAccepted&&enabled.includes(r.raw)?r.raw:r.baseline;
const baselineCorrect=correct(scored,r=>r.baseline),v01Correct=correct(scored,r=>r.v01Raw),v02Correct=correct(scored,r=>r.v02Raw),initialHybrid=correct(scored,hybrid);
const noLanguageLoss=['en','bn','hi'].every(lang=>{const s=scored.filter(r=>r.language===lang);return correct(s,hybrid)>=correct(s,r=>r.baseline);});
if(!(initialHybrid>baselineCorrect&&initialHybrid>=v01Correct&&initialHybrid>=v02Correct&&noLanguageLoss))enabled=[];
const byLanguage=Object.fromEntries(['en','bn','hi'].map(lang=>{const s=scored.filter(r=>r.language===lang);return [lang,{n:s.length,raw:correct(s,r=>r.raw),baseline:correct(s,r=>r.baseline),v01:correct(s,r=>r.v01Raw),v02:correct(s,r=>r.v02Raw),hybrid:correct(s,hybrid)}]}));
const report={modelVersion:MODEL.version,weightSha256:crypto.createHash('sha256').update(fs.readFileSync(new URL('motionWeightsV03.mjs',import.meta.url))).digest('hex'),holdoutSha256:crypto.createHash('sha256').update(holdoutBytes).digest('hex'),
 provenance:'New independent agent-authored motion holdout held until weights frozen; not the previous 36-case challenge; no human/video ground truth',
 gate:'Per-label accepted>=3, >=80% accepted precision, >=2 changed, >=2 wins, zero losses; aggregate hybrid strictly above strong baseline and at least prior raw heads, no language loss.',
 n:scored.length,raw:correct(scored,r=>r.raw),baseline:baselineCorrect,v01Raw:v01Correct,v02Raw:v02Correct,v02Baseline:correct(scored,r=>r.v02Baseline),candidateAccepted:scored.filter(r=>r.candidateAccepted).length,hybrid:correct(scored,hybrid),labelEvidence,enabled,byLanguage,rows:scored};
fs.writeFileSync(new URL('motionIndependentEvaluationV03.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
fs.writeFileSync(new URL('motionPromotionV03.mjs',import.meta.url),'// No retraining on the independent motion holdout.\nexport default '+JSON.stringify({version:MODEL.version,labels:enabled,holdoutSha256:report.holdoutSha256})+';\n');
const {rows:_,...summary}=report;console.log(JSON.stringify(summary,null,2));

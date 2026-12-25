import fs from 'node:fs';import crypto from 'node:crypto';
import {MOTION_LABELS,motionFeatures,allowedMotionLabels,strongMotionBaseline} from './motionFeaturesV03.mjs';
const read=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8').trim().split('\n').map(JSON.parse);
const prior=read('dataset.jsonl'),fresh=read('motionTrainingV03.jsonl');
const oldGroups=new Set(prior.map(r=>r.projectId)),oldTexts=new Set(prior.map(r=>r.text.normalize('NFKC').trim().toLowerCase()));
const groupSplit=new Map(),seen=new Set();
for(const r of fresh){
 const key=r.text.normalize('NFKC').trim().toLowerCase();
 if(oldGroups.has(r.group)||oldTexts.has(key)||seen.has(key)||!['train','validation'].includes(r.split)||!MOTION_LABELS.includes(r.expectedMotion)||!r.rationale)throw Error('Motion dataset leakage or invalid row '+r.group);
 if(groupSplit.has(r.group)&&groupSplit.get(r.group)!==r.split)throw Error('Motion project crosses split');
 groupSplit.set(r.group,r.split);seen.add(key);
}
const rows=[...prior.filter(r=>r.split!=='test').map(r=>({group:r.projectId,split:r.split,language:r.language,duration:r.duration,previous:r.previous,text:r.text,route:r.labels.route,candidateType:'unknown',expectedMotion:r.labels.motion,source:'prior',weight:.6})),
 ...fresh.map(r=>({...r,source:'specialist',weight:2}))];
const train=rows.filter(r=>r.split==='train'),val=rows.filter(r=>r.split==='validation');
const raw=train.map(r=>motionFeatures(r.text,r,r.duration)),freq=new Map();
for(const f of raw)for(const k of f.keys())freq.set(k,(freq.get(k)||0)+1);
const vocab=Object.fromEntries([...freq].filter(([k,n])=>!k.startsWith('w:')&&!k.startsWith('g:')||n>=2).map(([k])=>k).sort().map((k,i)=>[k,i]));
const sparse=r=>[...motionFeatures(r.text,r,r.duration)].filter(([k])=>Object.hasOwn(vocab,k)).map(([k,v])=>[vocab[k],v]);
const tr=train.map(r=>({...r,x:sparse(r)})),va=val.map(r=>({...r,x:sparse(r)}));
const W=MOTION_LABELS.map(()=>Array(Object.keys(vocab).length).fill(0));
function probabilities(x,T=1){const z=W.map(w=>x.reduce((n,[i,v])=>n+w[i]*v,0)/T),m=Math.max(...z),p=z.map(x=>Math.exp(x-m)),sum=p.reduce((a,b)=>a+b,0);return p.map(x=>x/sum);}
const weightSum=tr.reduce((s,r)=>s+r.weight,0);
const loss=(data,T=1)=>data.reduce((sum,r)=>sum-r.weight*Math.log(Math.max(1e-12,probabilities(r.x,T)[MOTION_LABELS.indexOf(r.expectedMotion)])),0)/data.reduce((s,r)=>s+r.weight,0);
const before=loss(tr);
for(let epoch=0;epoch<260;epoch++){
 const G=W.map(w=>w.map(()=>0));for(const r of tr){const p=probabilities(r.x),y=MOTION_LABELS.indexOf(r.expectedMotion);for(let c=0;c<W.length;c++)for(const [i,v] of r.x)G[c][i]+=r.weight*(p[c]-(c===y?1:0))*v;}
 for(let c=0;c<W.length;c++)for(let i=0;i<W[c].length;i++)W[c][i]-=.45*(G[c][i]/weightSum+.012*W[c][i]);
}
const temperature=[.5,.75,1,1.25,1.5,2,3,4].reduce((best,T)=>loss(va,T)<loss(va,best)?T:best,1);
function score(r){const p=probabilities(r.x,temperature),allowed=allowedMotionLabels(r.route,r.candidateType);return MOTION_LABELS.map((label,i)=>({label,confidence:p[i]})).filter(a=>allowed.includes(a.label)).sort((a,b)=>b.confidence-a.confidence)[0]??{label:null,confidence:0};}
const scored=va.map(r=>({...r,predicted:score(r)}));
const thresholds={};
for(const label of MOTION_LABELS){
 thresholds[label]=1.01;
 for(const t of [.45,.55,.65,.75,.85,.9]){
  const accepted=scored.filter(r=>r.predicted.label===label&&r.predicted.confidence>=t);
  if(accepted.length>=4&&accepted.some(r=>r.source==='specialist')&&accepted.filter(r=>r.expectedMotion===label).length/accepted.length>=.85){thresholds[label]=t;break;}
 }
}
const corpusSha=crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const model={version:'pulsecut-motion-v0.3-'+corpusSha.slice(0,12),corpusSha,vocab,weights:W.map(w=>w.map(x=>Number(x.toFixed(9)))),temperature,thresholds};
const modelText='// Independently initialized motion head; fit train groups only.\nexport default '+JSON.stringify(model)+';\n';
fs.writeFileSync(new URL('motionWeightsV03.mjs',import.meta.url),modelText);
const metrics=set=>({n:set.length,raw:set.filter(r=>r.predicted.label===r.expectedMotion).length,baseline:set.filter(r=>strongMotionBaseline(r.text,r)===r.expectedMotion).length,accepted:set.filter(r=>r.predicted.label&&r.predicted.confidence>=thresholds[r.predicted.label]).length,acceptedCorrect:set.filter(r=>r.predicted.label===r.expectedMotion&&r.predicted.confidence>=thresholds[r.predicted.label]).length});
const report={version:model.version,counts:{train:tr.length,validation:va.length,newTrain:tr.filter(r=>r.source==='specialist').length,newValidation:va.filter(r=>r.source==='specialist').length,features:Object.keys(vocab).length},loss:[before,loss(tr)],temperature,thresholds,validation:metrics(scored),newValidation:metrics(scored.filter(r=>r.source==='specialist')),weightSha256:crypto.createHash('sha256').update(modelText).digest('hex')};
fs.writeFileSync(new URL('motionEvaluationV03.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));

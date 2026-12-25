// Fixed selective-promotion gate. Run exactly once on the independently
// authored holdout AFTER weights/thresholds are frozen. No hyperparameter
// search, weight updates or retraining on these rows.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {predict,baselinePredict} from './editorialRanker.mjs';
import MODEL from './editorialWeights.mjs';
const root=new URL('./',import.meta.url);
const holdoutBytes=fs.readFileSync(new URL('independentHoldoutV02.jsonl',root));
const rows=holdoutBytes.toString('utf8').trim().split('\n').map(JSON.parse);
const data=fs.readFileSync(new URL('dataset.jsonl',root),'utf8').trim().split('\n').map(JSON.parse);
const groups=new Set(data.map(r=>r.projectId)),texts=new Set(data.map(r=>r.text.normalize('NFKC').toLowerCase().trim()));
const seenGroups=new Set(),seenTexts=new Set();
for(const r of rows){
 const key=r.text.normalize('NFKC').toLowerCase().trim();
 if(groups.has(r.group)||texts.has(key)||seenGroups.has(r.group)||seenTexts.has(key)||!r.expected||!r.rationale)throw Error('Holdout leak or malformed '+r.group);
 seenGroups.add(r.group);seenTexts.add(key);
}
if(rows.length!==36||['en','bn','hi'].some(lang=>rows.filter(r=>r.language===lang).length!==12))throw Error('Expected frozen 36-case external holdout');
const old=await import(process.argv[2]||'../model-baseline/editorialRanker.mjs');
const scored=rows.map(r=>{
 const context={previous:r.previous};const p=predict(r.text,context,r.duration),b=baselinePredict(r.text,context,r.duration);
 const prior=old.predict(r.text,context,r.duration),priorB=old.baselinePredict(r.text,context,r.duration);
 return {...r,predicted:Object.fromEntries(['route','motion','pace'].map(k=>[k,p[k].label])),confidence:Object.fromEntries(['route','motion','pace'].map(k=>[k,p[k].confidence])),
  candidate:Object.fromEntries(['route','motion','pace'].map(k=>[k,p[k].candidateAccepted])),
  baseline:Object.fromEntries(['route','motion','pace'].map(k=>[k,b[k].label])),
  priorRaw:Object.fromEntries(['route','motion','pace'].map(k=>[k,prior[k].label])),
  priorBaseline:Object.fromEntries(['route','motion','pace'].map(k=>[k,priorB[k].label])),
  priorHybrid:Object.fromEntries(['route','motion','pace'].map(k=>[k,k==='route'&&prior[k].accepted?prior[k].label:priorB[k].label]))};
});
const enabled={},metrics={};
for(const k of ['route','motion','pace']){
 const hybrid=r=>r.candidate[k]?r.predicted[k]:r.baseline[k];
 const correct=(set,fn)=>set.filter(r=>fn(r)===r.expected[k]).length;
 const changed=scored.filter(r=>r.candidate[k]&&r.predicted[k]!==r.baseline[k]);
 const wins=changed.filter(r=>r.predicted[k]===r.expected[k]&&r.baseline[k]!==r.expected[k]).length;
 const losses=changed.filter(r=>r.predicted[k]!==r.expected[k]&&r.baseline[k]===r.expected[k]).length;
 const accepted=scored.filter(r=>r.candidate[k]);
 const byLanguage=Object.fromEntries(['en','bn','hi'].map(lang=>{const s=scored.filter(r=>r.language===lang);return [lang,{n:s.length,raw:correct(s,r=>r.predicted[k]),baseline:correct(s,r=>r.baseline[k]),hybrid:correct(s,hybrid),prior:correct(s,r=>r.priorHybrid[k])}]}));
 const baselineCorrect=correct(scored,r=>r.baseline[k]),priorHybridCorrect=correct(scored,r=>r.priorHybrid[k]),hybridCorrect=correct(scored,hybrid);
 // Predefined conservative promotion: enough eligible coverage, at
 // least two rescued baseline errors, at most one new error, strict net
 // advantage over both strong rule baseline and previous runtime labels,
 // and no language loses correctness against the strong baseline.
 enabled[k]=accepted.length>=10&&changed.length>=3&&wins>=2&&losses<=1&&hybridCorrect>baselineCorrect&&hybridCorrect>priorHybridCorrect&&Object.values(byLanguage).every(x=>x.hybrid>=x.baseline);
 metrics[k]={n:scored.length,raw:correct(scored,r=>r.predicted[k]),baseline:baselineCorrect,priorRaw:correct(scored,r=>r.priorRaw[k]),priorBaseline:correct(scored,r=>r.priorBaseline[k]),priorHybrid:priorHybridCorrect,
  accepted:accepted.length,acceptedCorrect:correct(accepted,r=>r.predicted[k]),changed:changed.length,wins,losses,hybrid:hybridCorrect,byLanguage,enabled:enabled[k]};
}
const report={modelVersion:MODEL.version,holdoutSha256:crypto.createHash('sha256').update(holdoutBytes).digest('hex'),weightSha256:crypto.createHash('sha256').update(fs.readFileSync(new URL('editorialWeights.mjs',root))).digest('hex'),provenance:'Independent original authored scenarios, different agent, held privately until weight freeze; no media or human editor ground truth',gate:'Fixed: accepted >=10, changed >=3, wins >=2, losses <=1, strict hybrid gain over strong baseline and prior hybrid, no language regression against strong baseline',metrics,rows:scored};
fs.writeFileSync(new URL('independentEvaluationV02.json',root),JSON.stringify(report,null,2)+'\n');
fs.writeFileSync(new URL('editorialPromotion.mjs',root),'// Frozen independent promotion; weights were not retrained.\nexport default '+JSON.stringify({version:MODEL.version,enabled,holdoutSha256:report.holdoutSha256})+';\n');
console.log(JSON.stringify({modelVersion:MODEL.version,holdoutSha256:report.holdoutSha256,metrics},null,2));

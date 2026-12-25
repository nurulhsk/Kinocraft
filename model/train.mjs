import fs from 'node:fs';
import crypto from 'node:crypto';
import {LABELS,features,baselineLabels,normalize} from './features.mjs';
const rows=fs.readFileSync(new URL('./corpus.tsv',import.meta.url),'utf8').split(/\r?\n/).filter(l=>l&&!l.startsWith('#')).map((line,i)=>{
 const [split,projectId,language,seconds,route,motion,pace,previous,text,rationale]=line.split('|');
 return {id:'original-'+String(i+1).padStart(3,'0'),split,projectId,language,duration:Number(seconds),text,previous:previous||undefined,availableRoutes:[...LABELS.route],labels:{route,motion,pace},provenance:'original-curated',rationale};
});
const groups=new Map(),texts=new Set();
for(const row of rows){if(!row.text||!row.rationale||!['train','validation','test'].includes(row.split)||Object.keys(LABELS).some(k=>!LABELS[k].includes(row.labels[k])))throw Error('Malformed row '+row.id);if(groups.has(row.projectId)&&groups.get(row.projectId)!==row.split)throw Error('Project split leakage');groups.set(row.projectId,row.split);const key=normalize(row.text);if(texts.has(key))throw Error('Duplicate text');texts.add(key);}
fs.writeFileSync(new URL('./dataset.jsonl',import.meta.url),rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
const t=rows.filter(r=>r.split==='train'),v=rows.filter(r=>r.split==='validation'),te=rows.filter(r=>r.split==='test');
const raw=t.map(r=>features(r.text,r,r.duration));
const frequency=new Map();for(const f of raw)for(const key of f.keys())frequency.set(key,(frequency.get(key)||0)+1);
const vocab=Object.fromEntries([...frequency.entries()].filter(([k,n])=>!k.startsWith('g:')&&!k.startsWith('w:')||n>=2).map(([k])=>k).sort().map((k,i)=>[k,i]));
const sparse=r=>[...features(r.text,r,r.duration)].filter(([k])=>Object.hasOwn(vocab,k)).map(([k,x])=>[vocab[k],x]);
const train=t.map(r=>({...r,x:sparse(r)})),val=v.map(r=>({...r,x:sparse(r)})),test=te.map(r=>({...r,x:sparse(r)}));
const softmax=z=>{let max=Math.max(...z);let e=z.map(a=>Math.exp(a-max));let d=e.reduce((a,b)=>a+b,0);return e.map(a=>a/d);};
const predict=(W,x,T=1)=>softmax(W.map(w=>x.reduce((sum,[i,f])=>sum+w[i]*f,0)/T));
const argmax=p=>p.indexOf(Math.max(...p));
const nll=(W,data,axis,T)=>data.reduce((a,r)=>a-Math.log(Math.max(1e-12,predict(W,r.x,T)[LABELS[axis].indexOf(r.labels[axis])])),0)/data.length;
const axes={}, metrics={};
function evaluate(data,axis,fn,threshold=null) {
 const labels=LABELS[axis];const confusion=Object.fromEntries(labels.map(l=>[l,Object.fromEntries(labels.map(k=>[k,0]))]));let correct=0,accepted=0,acceptedCorrect=0,nll=0,brier=0;const byLanguage={},bins=Array.from({length:5},()=>({n:0,correct:0,sumConfidence:0}));
 for(const r of data){const result=fn(r);const p=result.p,y=r.labels[axis],wanted=labels.indexOf(y); const good=result.label===y;correct+=good;confusion[y][result.label]++; const lg=byLanguage[r.language]??={n:0,correct:0};lg.n++;lg.correct+=good;
 if(p){let confidence=p[argmax(p)]; if(confidence>=threshold){accepted++;acceptedCorrect+=good;}nll-=Math.log(Math.max(p[wanted],1e-12));brier+=p.reduce((s,q,j)=>s+(q-(j===wanted?1:0))**2,0);const b=bins[Math.min(4,Math.floor(confidence*5))];b.n++;b.correct+=good;b.sumConfidence+=confidence; }
 }
 const macroF1=labels.reduce((s,l)=>{let tp=confusion[l][l],fn=Object.values(confusion[l]).reduce((a,b)=>a+b,0)-tp,fp=Object.values(confusion).reduce((a,b)=>a+b[l],0)-tp;return s+((2*tp+fp+fn)?2*tp/(2*tp+fp+fn):0)},0)/labels.length;
 return {n:data.length,correct,accuracy:correct/data.length,macroF1,confusion,byLanguage,...(threshold!==null?{accepted,acceptedCorrect,coverage:accepted/data.length,selectiveAccuracy:accepted?acceptedCorrect/accepted:null,nll:nll/data.length,brier:brier/data.length,ece:bins.reduce((s,b)=>s+(b.n?Math.abs(b.correct/b.n-b.sumConfidence/b.n)*b.n/data.length:0),0),bins}: {})};
}
for(const axis of Object.keys(LABELS)){
 const labels=LABELS[axis];const W=labels.map(()=>Array(Object.keys(vocab).length).fill(0));const initialNll=nll(W,train,axis,1);
 // Full-batch multiclass gradient descent, train groups only, weights from zero.
 for(let epoch=0;epoch<240;epoch++) {
  const G=W.map(w=>w.map(()=>0));for(const r of train){const p=predict(W,r.x),y=labels.indexOf(r.labels[axis]);for(let c=0;c<labels.length;c++)for(const [i,f] of r.x)G[c][i]+=(p[c]-(c===y?1:0))*f;}
  for(let c=0;c<labels.length;c++)for(let i=0;i<W[c].length;i++)W[c][i]-=.5*(G[c][i]/train.length+.012*W[c][i]);
 }
 const fitNll=nll(W,train,axis,1);
 // Tune one scalar using validation only; never inspect test while selecting.
 const temperatures=[.5,.75,1,1.25,1.5,2,3,4];
 const temperature=temperatures.reduce((best,T)=>nll(W,val,axis,T)<nll(W,val,axis,best)?T:best,1);
 const run=r=>{const p=predict(W,r.x,temperature);return {label:labels[argmax(p)],p};};
 let threshold=1.01; // abstain entirely if validation cannot support coverage
 for(const candidate of [.35,.45,.55,.65,.75,.85,.9]){const m=evaluate(val,axis,run,candidate);if(m.accepted>=10&&m.selectiveAccuracy>=.85){threshold=candidate;break;}}
 axes[axis]={weights:W.map(w=>w.map(a=>Number(a.toFixed(9)))),temperature,threshold};
 const counts=Object.fromEntries(labels.map(l=>[l,t.filter(r=>r.labels[axis]===l).length])); const prior=labels.reduce((a,b)=>counts[a]>=counts[b]?a:b);
 metrics[axis]={trainInitialNll:initialNll,trainFittedNll:fitNll,temperature,threshold,validation:evaluate(val,axis,run,threshold),test:evaluate(test,axis,run,threshold),deterministicBaselineTest:evaluate(test,axis,r=>({label:baselineLabels(r.text,r,r.duration)[axis]})),majorityBaselineTest:evaluate(test,axis,()=>({label:prior}))};
}
const corpusHash=crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const MODEL={version:'pulsecut-owned-linear-v0.2-'+corpusHash.slice(0,12),corpusHash,vocab,axes};
const modelBody=JSON.stringify(MODEL); fs.writeFileSync(new URL('./editorialWeights.mjs',import.meta.url),'// Generated from original curated training groups only.\nexport default '+modelBody+';\n');
const result={version:MODEL.version,corpusHash,weightSha256:crypto.createHash('sha256').update(modelBody).digest('hex'),counts:{train:t.length,validation:v.length,test:te.length,groups:groups.size,features:Object.keys(vocab).length},metrics};
fs.writeFileSync(new URL('./evaluation.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({version:result.version,counts:result.counts,weightSha256:result.weightSha256,axes:Object.fromEntries(Object.entries(metrics).map(([k,m])=>[k,{loss:[m.trainInitialNll,m.trainFittedNll],validation:[m.validation.accuracy,m.validation.coverage,m.validation.selectiveAccuracy],test:[m.test.accuracy,m.test.coverage,m.test.selectiveAccuracy,m.test.ece],baseline:m.deterministicBaselineTest.accuracy,majority:m.majorityBaselineTest.accuracy,threshold:m.threshold}]))},null,2));

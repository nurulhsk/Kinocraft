import fs from 'node:fs';
import crypto from 'node:crypto';
const path=new URL('physical-relation-training-v6.json',import.meta.url);
const bytes=fs.readFileSync(path),data=JSON.parse(bytes);
const groups=new Set(data.train.map(r=>r.group));
if(data.validation.some(r=>groups.has(r.group)))throw Error('Group leakage');
const score=(x,w)=>x.reduce((s,v,i)=>s+v*w[i],0);
let w=Array(6).fill(0);
for(let i=0;i<1800;i++){const g=w.map(x=>-.011*x);for(const r of data.train){const x=r.a.map((v,j)=>(v-r.b[j])*(r.prefer==='a'?1:-1)),f=1/(1+Math.exp(score(x,w)));for(let j=0;j<x.length;j++)g[j]+=x[j]*f/data.train.length;}w=w.map((v,j)=>v+.15*g[j]);}
const weights=w.map(x=>Number(x.toFixed(8)));
const baseline=x=>x[0]+x[1]+x[2];const evaluate=rows=>({n:rows.length,learned:rows.filter(r=>(score(r.a,weights)>=score(r.b,weights)?'a':'b')===r.prefer).length,baseline:rows.filter(r=>(baseline(r.a)>=baseline(r.b)?'a':'b')===r.prefer).length});
const result={version:6,features:data.featureNames,weights,trainingSha256:crypto.createHash('sha256').update(bytes).digest('hex'),metrics:{train:evaluate(data.train),validation:evaluate(data.validation)}};
const out=new URL('../src/utils/vectorPhysicalRelationWeights.ts',import.meta.url);fs.writeFileSync(out,'// First-party synthetic physical relation training, not a physics or vision model.\nexport const physicalRelationModel='+JSON.stringify(result,null,2)+' as const;\n');
console.log(result,crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex'));
